import type { Inspection, InspectionKind, PeopleDirectory } from '@modig/shared';
import { useCallback, useMemo, useState } from 'react';
import { Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { useFollowUps } from '../features/deviationLog/queries';
import { InspectionNotFound } from '../features/inspections/InspectionNotFound';
import { inspectionHref } from '../features/inspections/listFilter';
import { useInspection } from '../features/inspections/queries';
import { boardSheet, WITH_DEVIATION_PAGES } from '../features/print/board/model';
import {
  parseAppendix,
  parseCards,
  parseDeviationsPerPage,
  parseMode,
  parseQualityMode,
  printPath,
} from '../features/print/links';
import { defaultDeviationsPerPage, inspectionPrint } from '../features/print/model';
import { PrintLoadError, PrintLoading, PrintMessage } from '../features/print/PrintStates';
import { Toggle } from '../features/print/PrintToolbar';
import { PrintView } from '../features/print/PrintView';
import { qualityCheckPrintout } from '../features/print/quality/model';
import { spotCheckPrint } from '../features/print/spot/model';
import { usePrintImages } from '../features/print/usePrintImages';
import { isMissing } from '../lib/api';
import { personName, usePeopleDirectory } from '../lib/usePeople';
import { modelName, useSettings } from '../lib/useSettings';

/** One empty directory, so the model isn't rebuilt on every render after a failed load. */
const NO_PEOPLE: PeopleDirectory = [];

/**
 * /inspections/:id/print?mode=blank|report|board[&deviationsPerPage=2|4][&appendix=1][&cards=1]
 * [&autoprint=1] — the blank checklist for the walk-round, the report (brief §6) or the board
 * sheet. Without a mode: the report once finalised, else the blank checklist. A report prints 2
 * deviation cards per page, or 4 when none has a photo, unless the address asks for the other.
 * `appendix=1` adds the frozen checklist's reference images; `cards=1` adds the open deviations'
 * cards to the board sheet.
 *
 * /quality-checks/:id/print?mode=report|checklist|deviations|board|instructions
 * [&deviationsPerPage=2|4][&cards=1][&autoprint=1] — a quality check's entire report (the
 * default), a part of it, its board sheet or its instructions, cards as for a report.
 *
 * /spot-checks/:id/print[?deviationsPerPage=2|4][&autoprint=1] — a spot check's findings, cards
 * as for a report.
 * Each address sends the other kinds to their own, with the same query.
 */
export function InspectionPrintPage({ kind }: { kind: InspectionKind }) {
  const { id = '' } = useParams();
  const { search } = useLocation();
  const query = useInspection(id);
  // Asked for here, so they load alongside the inspection; the documents read them from the cache.
  const settings = useSettings();
  const people = usePeopleDirectory();
  const inspection = query.data?.inspection;

  if (isMissing(query.error)) {
    return (
      <PrintMessage>
        <InspectionNotFound kind={kind} />
      </PrintMessage>
    );
  }
  if (inspection && inspection.kind !== kind) {
    return <Navigate to={`${printPath(inspection.kind, inspection.id)}${search}`} replace />;
  }
  const failed = query.isError ? query : settings.isError ? settings : null;
  if (failed) return <PrintLoadError query={failed} />;
  // Waited for (an autoprint would otherwise print emails), but not needed: a failed load prints
  // the emails.
  if (!inspection || people.isPending) return <PrintLoading />;
  const directory = people.data ?? NO_PEOPLE;
  switch (inspection.kind) {
    case 'quality':
      return <QualityCheckPrint inspection={inspection} directory={directory} />;
    case 'spot':
      return <SpotCheckPrint inspection={inspection} directory={directory} />;
    case 'final':
      return <FinalInspectionPrint inspection={inspection} directory={directory} />;
  }
}

type PrintProps = { inspection: Inspection; directory: PeopleDirectory };

/** Changes the address in place; a changed layout must not print again by itself. */
function useAddressChoices() {
  const [params, setParams] = useSearchParams();
  const setParam = useCallback(
    (name: string, value: string | null) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value === null) next.delete(name);
          else next.set(name, value);
          next.delete('autoprint');
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const dropAutoprint = useCallback(() => setParam('autoprint', null), [setParam]);
  return { params, setParam, dropAutoprint };
}

function FinalInspectionPrint({ inspection, directory }: PrintProps) {
  const settings = useSettings();
  const { params, setParam, dropAutoprint } = useAddressChoices();
  const mode =
    parseMode(params.get('mode')) ?? (inspection.state === 'finalised' ? 'report' : 'blank');
  const appendix = parseAppendix(params.get('appendix'));
  const cards = parseCards(params.get('cards'));
  const board = mode === 'board';
  // The board sheet lists what is still open. Waited for there, so it is laid out once, but not
  // needed: if they can't be read, every deviation is listed.
  const followUps = useFollowUps(inspection.id);
  const [printedAt] = useState(() => new Date());

  const model = useMemo(() => {
    if (!settings.data || (board && followUps.isPending)) return null;
    const context = {
      companyName: settings.data.companyName,
      modelLabel: modelName(settings.data.machineModels, inspection.front.modelCode),
      personName: (email: string) => personName(directory, email),
    };
    return mode === 'board'
      ? boardSheet(inspection, 'final', {
          ...context,
          followUps: followUps.data?.followUps,
          printedAt,
          origin: window.location.origin,
          cards,
        })
      : inspectionPrint(inspection, mode, context);
  }, [
    inspection,
    settings.data,
    mode,
    board,
    directory,
    followUps.isPending,
    followUps.data,
    printedAt,
    cards,
  ]);
  const images = usePrintImages(model, settings.data?.logoImageId, { appendix });
  if (!model || images.loading) return <PrintLoading />;

  const machine = inspection.front.machineName.trim();
  const perPage =
    parseDeviationsPerPage(params.get('deviationsPerPage')) ?? defaultDeviationsPerPage(model);
  return (
    <PrintView
      model={model}
      images={images}
      subject={`${inspection.number}${machine ? ` · ${machine}` : ''}`}
      back={{ to: inspectionHref('final', inspection.id), label: 'Back to the inspection' }}
      mode={{ value: mode, onChange: (value) => setParam('mode', value) }}
      deviationsPerPage={{
        value: perPage,
        onChange: (value) => setParam('deviationsPerPage', String(value)),
      }}
      appendix={{ value: appendix, onChange: (value) => setParam('appendix', value ? '1' : null) }}
      choices={
        board && (
          <Toggle
            label={WITH_DEVIATION_PAGES}
            value={cards}
            onChange={(value) => setParam('cards', value ? '1' : null)}
          />
        )
      }
      autoprint={params.get('autoprint') === '1'}
      onAutoprinted={dropAutoprint}
    />
  );
}

/** No Word export and no reference images: a quality check's report is printed or saved as PDF. */
function QualityCheckPrint({ inspection, directory }: PrintProps) {
  const settings = useSettings();
  const { params, setParam, dropAutoprint } = useAddressChoices();
  const mode = parseQualityMode(params.get('mode')) ?? 'report';
  const cards = parseCards(params.get('cards'));
  // Closed deviations print how they were closed. Waited for, so the cards are laid out once,
  // but not needed: if they can't be read, every card has its lines to fill in.
  const followUps = useFollowUps(inspection.id);
  const [printedAt] = useState(() => new Date());

  const model = useMemo(
    () =>
      settings.data && !followUps.isPending
        ? qualityCheckPrintout(inspection, mode, {
            companyName: settings.data.companyName,
            modelLabel: modelName(settings.data.machineModels, inspection.front.modelCode),
            personName: (email) => personName(directory, email),
            followUps: followUps.data?.followUps,
            printedAt,
            origin: window.location.origin,
            cards,
          })
        : null,
    [
      inspection,
      settings.data,
      mode,
      directory,
      followUps.isPending,
      followUps.data,
      printedAt,
      cards,
    ],
  );
  const images = usePrintImages(model, settings.data?.logoImageId, { appendix: false });
  if (!model || images.loading) return <PrintLoading />;

  const perPage =
    parseDeviationsPerPage(params.get('deviationsPerPage')) ?? defaultDeviationsPerPage(model);
  return (
    <PrintView
      model={model}
      images={images}
      subject={model.subject}
      revision={model.document === 'board' ? undefined : model.revisionLabel}
      back={{ to: inspectionHref('quality', inspection.id), label: 'Back to the quality check' }}
      qualityMode={{ value: mode, onChange: (value) => setParam('mode', value) }}
      choices={
        mode === 'board' && (
          <Toggle
            label={WITH_DEVIATION_PAGES}
            value={cards}
            onChange={(value) => setParam('cards', value ? '1' : null)}
          />
        )
      }
      deviationsPerPage={{
        value: perPage,
        onChange: (value) => setParam('deviationsPerPage', String(value)),
      }}
      autoprint={params.get('autoprint') === '1'}
      onAutoprinted={dropAutoprint}
    />
  );
}

/** A spot check's findings, as cards with their photos: printed or saved as PDF. */
function SpotCheckPrint({ inspection, directory }: PrintProps) {
  const settings = useSettings();
  const { params, setParam, dropAutoprint } = useAddressChoices();
  // Closed findings print how they were closed. Waited for, so the cards are laid out once, but
  // not needed: if they can't be read, every card has its lines to fill in.
  const followUps = useFollowUps(inspection.id);

  const model = useMemo(
    () =>
      settings.data && !followUps.isPending
        ? spotCheckPrint(inspection, {
            companyName: settings.data.companyName,
            modelLabel: modelName(settings.data.machineModels, inspection.front.modelCode),
            personName: (email) => personName(directory, email),
            followUps: followUps.data?.followUps,
          })
        : null,
    [inspection, settings.data, directory, followUps.isPending, followUps.data],
  );
  const images = usePrintImages(model, settings.data?.logoImageId, { appendix: false });
  if (!model || images.loading) return <PrintLoading />;

  const perPage =
    parseDeviationsPerPage(params.get('deviationsPerPage')) ?? defaultDeviationsPerPage(model);
  return (
    <PrintView
      model={model}
      images={images}
      subject={model.subject}
      back={{ to: inspectionHref('spot', inspection.id), label: 'Back to the spot check' }}
      deviationsPerPage={{
        value: perPage,
        onChange: (value) => setParam('deviationsPerPage', String(value)),
      }}
      autoprint={params.get('autoprint') === '1'}
      onAutoprinted={dropAutoprint}
    />
  );
}

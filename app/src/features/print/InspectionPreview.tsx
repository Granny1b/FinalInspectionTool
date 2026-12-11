import type { Inspection, PeopleDirectory } from '@modig/shared';
import { useMemo, useState } from 'react';
import { personName, usePeopleDirectory } from '../../lib/usePeople';
import { modelName, useSettings } from '../../lib/useSettings';
import { useFollowUps } from '../deviationLog/queries';
import { boardSheet, WITH_DEVIATION_PAGES } from './board/model';
import {
  inspectionPrint,
  INSPECTION_PRINT_MODE_LABELS,
  INSPECTION_PRINT_MODES,
  type InspectionPrintMode,
} from './model';
import { PrintPreviewDialog } from './PrintPreviewDialog';
import { Segmented, Toggle } from './PrintToolbar';

/** One empty directory, so the model isn't rebuilt on every render after a failed load. */
const NO_PEOPLE: PeopleDirectory = [];

type Props = {
  /** As the page shows it, unsaved edits included (inspectionOnScreen). */
  inspection: Inspection;
  /**
   * Prints that mode as the page's Print / Save PDF does (saving first); `cards`: the board sheet
   * with its deviation pages.
   */
  onPrint: (mode: InspectionPrintMode, cards: boolean) => void;
  onClose: () => void;
};

/**
 * The inspection's printout in the preview dialog: the report first (what an inspector most
 * wants to check before printing), the blank checklist or the board sheet, at 2 deviation cards
 * per page as the Print / Save PDF menu opens it.
 */
export function InspectionPreview({ inspection, onPrint, onClose }: Props) {
  const settings = useSettings();
  const [mode, setMode] = useState<InspectionPrintMode>('report');
  const [cards, setCards] = useState(false);
  const board = mode === 'board';
  // The board sheet lists what is still open, as the print route does.
  const followUps = useFollowUps(inspection.id);
  const [printedAt] = useState(() => new Date());
  // "Finalised … by" names the person, as the print route does: waited for, so the cards aren't
  // laid out twice, but not needed (a failed load shows the email).
  const people = usePeopleDirectory();
  const directory = people.isPending ? null : (people.data ?? NO_PEOPLE);
  const model = useMemo(() => {
    if (!settings.data || !directory || (board && followUps.isPending)) return null;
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
  const machine = inspection.front.machineName.trim();

  return (
    <PrintPreviewDialog
      subject={`${inspection.number}${machine ? ` · ${machine}` : ''}`}
      model={model}
      logoImageId={settings.data?.logoImageId}
      choices={
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Segmented
            label="What to show"
            options={INSPECTION_PRINT_MODES.map((value) => ({
              value,
              label: INSPECTION_PRINT_MODE_LABELS[value],
            }))}
            value={mode}
            onChange={setMode}
          />
          {board && <Toggle label={WITH_DEVIATION_PAGES} value={cards} onChange={setCards} />}
        </div>
      }
      failed={settings.isError ? settings : null}
      onPrint={() => onPrint(mode, cards)}
      onClose={onClose}
    />
  );
}

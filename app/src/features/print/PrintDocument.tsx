import { useId, type Ref } from 'react';
import { AssemblyPrintDocument } from './assembly/AssemblyPrintDocument';
import { BoardSheetDocument } from './board/BoardSheetDocument';
import { ChecklistTable } from './ChecklistTable';
import { DeviationCards } from './DeviationCards';
import { DeviationTable } from './DeviationTable';
import { FrontPage } from './FrontPage';
import type { DeviationsPerPage, PrintModel } from './model';
import type { Printout } from './printout';
import { DeviationLogDocument } from './log/DeviationLogDocument';
import { InstructionsDocument } from './quality/InstructionsDocument';
import { QualityPrintDocument } from './quality/QualityPrintDocument';
import { ReferenceAppendix } from './ReferenceAppendix';
import type { CardPages } from './useCardPages';
import { PRINTS_MARGIN_BOXES } from './usePageFooter';
import type { PrintImages } from './usePrintImages';

type Props<Model extends Printout = Printout> = {
  model: Model;
  images: PrintImages;
  deviationsPerPage: DeviationsPerPage;
  /** The report's deviation cards on pages, once measured. */
  cardPages: CardPages;
  /** Print the "Include reference images" appendix (it has entries and its image URLs are in). */
  appendix: boolean;
  /** Data, images and fonts are all in: printing now gives the finished document. */
  ready: boolean;
  rootRef: Ref<HTMLDivElement>;
};

/**
 * The printed document, for the print route and the preview dialog alike: a final inspection's
 * (or template's) checklist, a quality check's report, a quality check's instructions, an
 * assembly instruction, the deviation log, or a check's board sheet.
 */
export function PrintDocument({ model, appendix, ...props }: Props) {
  switch (model.document) {
    case 'quality':
      // No reference images: a quality check's pictures are for the app, the report stays short.
      return <QualityPrintDocument model={model} {...props} />;
    case 'instructions':
      // The pictures are in the instructions, by their rows.
      return <InstructionsDocument model={model} {...props} />;
    case 'assembly':
      return <AssemblyPrintDocument model={model} {...props} />;
    case 'deviation-log':
      return <DeviationLogDocument model={model} {...props} />;
    case 'board':
      return <BoardSheetDocument model={model} {...props} />;
    default:
      return <ChecklistDocument model={model} appendix={appendix} {...props} />;
  }
}

/**
 * The document (brief §6): front page, checklist, deviations and, when asked for, the reference
 * images, each starting on a new page. The attributes on the root are what tests and autoprint
 * wait for.
 */
function ChecklistDocument({
  model,
  images,
  deviationsPerPage,
  cardPages,
  appendix,
  ready,
  rootRef,
}: Props<PrintModel>) {
  const checklistId = useId();
  // Margin boxes print the footer in Chromium; elsewhere each table repeats it at its foot.
  const fallbackFooter = PRINTS_MARGIN_BOXES ? null : model.footer;
  const subject = model.front.number ?? model.checklistTitle;
  const { deviations } = model;

  return (
    <div
      ref={rootRef}
      className="paper"
      data-print-root=""
      data-print-mode={model.mode}
      data-print-ready={ready ? 'true' : 'false'}
    >
      <FrontPage
        front={model.front}
        logoUrl={images.logoUrl}
        photoUrl={model.front.photoId ? (images.urls.get(model.front.photoId) ?? null) : null}
      />

      <section className="paper-sheet" aria-labelledby={checklistId}>
        <div className="paper-heading">
          <h2 id={checklistId}>Checklist</h2>
          <p>{model.checklistTitle}</p>
        </div>
        {model.sections.length === 0 ? (
          <p className="paper-empty">This checklist has no sections yet.</p>
        ) : (
          model.sections.map((section) => (
            <ChecklistTable
              key={section.number}
              section={section}
              fallbackFooter={fallbackFooter}
            />
          ))
        )}
      </section>

      {deviations.kind === 'lines' ? (
        <DeviationTable
          numbers={deviations.numbers}
          subject={subject}
          fallbackFooter={fallbackFooter}
        />
      ) : (
        <DeviationCards
          cards={deviations.cards}
          cardPages={cardPages}
          perPage={deviationsPerPage}
          subject={subject}
          imageUrls={images.urls}
        />
      )}

      {appendix && (
        <ReferenceAppendix
          entries={model.appendix}
          subject={subject}
          imageUrls={images.urls}
          fallbackFooter={fallbackFooter}
        />
      )}
    </div>
  );
}

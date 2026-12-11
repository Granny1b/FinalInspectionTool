/**
 * The documents the print machinery lays out (the print route, the preview dialog, the images,
 * the card pages and readiness): a final inspection's or template's checklist (`PrintModel`), a
 * quality check's report (`QualityPrintModel`), a quality check's instructions, printed from
 * its template (`InstructionsModel`), an assembly instruction or some of its tasks
 * (`AssemblyPrintModel`), the deviation log (`DeviationLogPrintModel`), and a check's board sheet
 * (`BoardSheetModel`).
 */
import { assemblyPrintImageIds, type AssemblyPrintModel } from './assembly/model';
import { boardImageIds, type BoardSheetModel } from './board/model';
import { logPrintImageIds, type DeviationLogPrintModel } from './log/model';
import { printedImageIds, type PrintModel } from './model';
import { instructionImageIds, type InstructionsModel } from './quality/instructions';
import { qualityImageIds, type QualityPrintModel } from './quality/model';

export type Printout =
  | PrintModel
  | QualityPrintModel
  | InstructionsModel
  | AssemblyPrintModel
  | DeviationLogPrintModel
  | BoardSheetModel;

/**
 * Every uploaded image the document shows (the logo aside), each once; a checklist's appendix
 * images only when it is printed. A quality check's report has no appendix.
 */
export function printoutImageIds(model: Printout, { appendix }: { appendix: boolean }): string[] {
  switch (model.document) {
    case 'quality':
      return qualityImageIds(model);
    case 'instructions':
      // Their pictures are the document itself, not an appendix.
      return instructionImageIds(model);
    case 'assembly':
      // As a quality check's instructions: the pictures are by their steps.
      return assemblyPrintImageIds(model);
    case 'deviation-log':
      return logPrintImageIds(model);
    case 'board':
      return boardImageIds(model);
    default:
      return printedImageIds(model, { appendix });
  }
}

/** The reference images' entries a checklist can add; a quality check's documents have none. */
export function appendixCount(model: Printout): number {
  return model.document === 'checklist' ? model.appendix.length : 0;
}

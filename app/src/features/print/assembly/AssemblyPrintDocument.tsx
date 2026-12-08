import { Fragment, useId, type ReactElement, type ReactNode, type Ref } from 'react';
import { ASSEMBLY_GUIDE_WORDING } from '../../assembly/wording';
import type { AppendixImage } from '../appendix';
import { GuideImage } from '../ReferenceAppendix';
import { PRINTS_MARGIN_BOXES } from '../usePageFooter';
import type { PrintImages } from '../usePrintImages';
import { ASSEMBLY_PRINT_KIND, type AssemblyPrintModel, type AssemblyPrintStep } from './model';
// The layout of a manual (a row's text, its details, its pictures) is the quality checks'.
import '../quality/quality-print.css';
import './assembly-print.css';

type Props = {
  model: AssemblyPrintModel;
  images: PrintImages;
  /** Data, images and fonts are all in: printing now gives the finished document. */
  ready: boolean;
  rootRef: Ref<HTMLDivElement>;
};

/**
 * An assembly instruction on the reports' paper: the cover (unless left out), then the tasks
 * printed, each with its steps as the app shows them, pictures included. Every page says what
 * the copy is: the revision and that it is uncontrolled when printed are on the cover, over the
 * first task and in the page footer. The attributes on the root are what tests wait for.
 *
 * Laid out as blocks that never split, as a quality check's instructions: a task's title with
 * the start of its first step, each step's text with its first pictures, and each further pair
 * of pictures. Browsers without margin boxes get the blocks as the rows of a table whose footer
 * repeats on every page.
 */
export function AssemblyPrintDocument({ model, images, ready, rootRef }: Props) {
  const headingId = useId();
  const fallbackFooter = PRINTS_MARGIN_BOXES ? null : model.footer;
  const blocks = model.tasks.flatMap((task): ReactElement[] => {
    const title = (
      <h3 className="paper-qi-section-title" data-section-ref={task.number}>
        <span className="paper-qc-section-stats">{task.stats}</span>
        <span className="paper-section-number">{task.number}</span>
        {task.title || 'Untitled task'}
      </h3>
    );
    if (task.steps.length === 0) {
      return [
        <div key={task.number} className="paper-qi-start">
          {title}
          <p className="paper-empty">No steps in this task.</p>
        </div>,
      ];
    }
    return task.steps.flatMap((step, index) =>
      stepBlocks(step, images.urls, index === 0 ? title : null),
    );
  });

  return (
    <div
      ref={rootRef}
      className="paper"
      data-print-root=""
      data-print-document="assembly"
      data-print-mode="assembly"
      data-print-ready={ready ? 'true' : 'false'}
    >
      {model.cover && <Cover model={model} logoUrl={images.logoUrl} />}
      <section className="paper-sheet" aria-labelledby={headingId}>
        <div className="paper-heading">
          <h2 id={headingId}>{ASSEMBLY_PRINT_KIND}</h2>
          <p>{model.checklistTitle}</p>
        </div>
        {/* What the copy is, where the work starts: also when the cover is left out. */}
        <p className="paper-as-control" data-print-control="">
          {model.draft && <strong>DRAFT – NOT PUBLISHED · </strong>}
          {model.control}
          {model.extract && ` · ${model.extract}`}
        </p>
        {blocks.length === 0 ? (
          <p className="paper-empty">This assembly instruction has no tasks.</p>
        ) : fallbackFooter ? (
          <table className="paper-appendix-flow paper-qi-flow">
            <tbody>
              {blocks.map((block, index) => (
                <tr key={index}>
                  <td>{block}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="paper-fallback-footer">
              <tr>
                <td>{fallbackFooter}</td>
              </tr>
            </tfoot>
          </table>
        ) : (
          blocks
        )}
      </section>
    </div>
  );
}

/**
 * A step as blocks that never split: its text with its first pictures (and the task's title
 * before it, for the task's first step), then each further pair of pictures.
 */
function stepBlocks(
  step: AssemblyPrintStep,
  urls: ReadonlyMap<string, string>,
  taskTitle: ReactNode,
): ReactElement[] {
  const [first, ...rest] = step.pictures;
  const pictures = (pair: AppendixImage[]) => (
    <div className="paper-guide-row">
      {pair.map((image, slot) => (
        <GuideImage
          key={slot}
          image={image}
          url={urls.get(image.imageId) ?? null}
          labels={ASSEMBLY_GUIDE_WORDING.verdicts}
        />
      ))}
    </div>
  );
  const parts = [step.partNumbers.join(' · '), step.assy && `in ${step.assy}`]
    .filter(Boolean)
    .join(', ');
  const details =
    step.instructions ||
    step.department ||
    step.fromPreAssembly ||
    step.bolts.length > 0 ||
    parts ||
    step.documents.length > 0;
  return [
    <div key={step.ref} className="paper-qi-start" data-row-ref={step.ref}>
      {taskTitle}
      <div className="paper-qi-row">
        <div className="paper-qi-row-head">
          <span className="paper-ref">{step.ref}</span>
          <p className="paper-qi-what">{step.text || 'No text yet'}</p>
          {step.time && <span className="paper-qi-time">{step.time}</span>}
        </div>
        {details && (
          <dl className="paper-qi-details">
            {step.instructions && <Detail label="Instructions">{step.instructions}</Detail>}
            {step.department && <Detail label="Done by">{step.department}</Detail>}
            {step.fromPreAssembly && <Detail label="Parts">From pre-assembly</Detail>}
            {step.bolts.length > 0 && <Detail label="Bolts">{step.bolts.join('\n')}</Detail>}
            {parts && <Detail label="Part numbers">{parts}</Detail>}
            {step.documents.length > 0 && (
              <Detail label="Documents">
                {step.documents
                  .map(({ name, target }) => (target ? `${name}: ${target}` : name))
                  .join('\n')}
              </Detail>
            )}
          </dl>
        )}
        {first && pictures(first)}
      </div>
    </div>,
    ...rest.map((pair, index) => (
      <div key={`${step.ref}-${index}`} className="paper-qi-more" data-row-ref={step.ref}>
        {pictures(pair)}
      </div>
    )),
  ];
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Fragment>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </Fragment>
  );
}

/**
 * Page 1: logo, the instruction's name, whether it is a draft, that the copy is uncontrolled and
 * which revision it is, what it is for (model, revision, when published, size, what was printed
 * and when), and the tasks printed as contents.
 */
function Cover({ model, logoUrl }: { model: AssemblyPrintModel; logoUrl: string }) {
  const titleId = useId();
  const contentsId = useId();
  return (
    <section className="paper-sheet" aria-labelledby={titleId}>
      <div className="paper-front paper-qc-front">
        <div className="paper-front-head">
          <img className="paper-logo" src={logoUrl} alt={model.companyName} />
          <p className="paper-front-number">{ASSEMBLY_PRINT_KIND}</p>
        </div>
        <h2 id={titleId} className="paper-title">
          {model.title}
        </h2>
        <p className="paper-company">{model.companyName}</p>
        {model.draft && (
          <div className="paper-state">
            <p className="paper-state-draft">DRAFT – NOT PUBLISHED</p>
          </div>
        )}
        <div className="paper-as-uncontrolled" data-print-uncontrolled="">
          <p className="paper-as-uncontrolled-title">
            UNCONTROLLED WHEN PRINTED<span> · {model.revisionLabel}</span>
          </p>
          <p>{model.notice}</p>
        </div>
        <dl className="paper-fields">
          {model.fields.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || ' '}</dd>
            </div>
          ))}
        </dl>
        {model.tasks.length > 0 && (
          <section className="paper-qi-contents" aria-labelledby={contentsId}>
            <h3 id={contentsId}>
              {model.extract ? `In this printout: ${model.extract}` : 'Contents'}
            </h3>
            <ol>
              {model.tasks.map((task) => (
                <li key={task.number}>
                  <span className="paper-section-number">{task.number}</span>
                  <span className="paper-qi-contents-title">{task.title || 'Untitled task'}</span>
                  <span className="paper-qi-contents-stats">{task.stats}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </section>
  );
}

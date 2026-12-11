import { SEVERITY_LABELS } from '@modig/shared';
import { useId, type Ref } from 'react';
import { DeviationCards } from '../DeviationCards';
import type { DeviationsPerPage } from '../model';
import { QUALITY_DEVIATIONS_TITLE } from '../quality/model';
import type { CardPages } from '../useCardPages';
import { PRINTS_MARGIN_BOXES } from '../usePageFooter';
import type { PrintImages } from '../usePrintImages';
import type { BoardGroup, BoardSheetModel } from './model';
import { QrCode } from './QrCode';
import './board-sheet.css';

type Props = {
  model: BoardSheetModel;
  images: PrintImages;
  deviationsPerPage: DeviationsPerPage;
  /** The cards on pages, once measured (when the cards are printed too). */
  cardPages: CardPages;
  /** Data, images and fonts are all in: printing now gives the finished document. */
  ready: boolean;
  rootRef: Ref<HTMLDivElement>;
};

/**
 * The board sheet (board/model.ts): the machine and what is open at a glance, then one table per
 * responsible with a box to tick and room to sign on every row; after it, when asked for, the
 * open deviations' cards with their photos. The attributes on the root are what tests and
 * autoprint wait for.
 */
export function BoardSheetDocument({
  model,
  images,
  deviationsPerPage,
  cardPages,
  ready,
  rootRef,
}: Props) {
  const titleId = useId();
  // Margin boxes print the footer in Chromium; elsewhere each table repeats it at its foot.
  const fallbackFooter = PRINTS_MARGIN_BOXES ? null : model.footer;
  const closed = model.total - model.open;

  return (
    <div
      ref={rootRef}
      className="paper paper-board"
      data-print-root=""
      data-print-mode={model.mode}
      data-print-ready={ready ? 'true' : 'false'}
    >
      <section className="paper-sheet" aria-labelledby={titleId}>
        <header>
          <div className="board-top">
            <p className="board-kicker">{model.kicker}</p>
            <img className="paper-qc-lead-logo" src={images.logoUrl} alt={model.companyName} />
          </div>
          <div className="board-title">
            <div>
              <h2 id={titleId} className="board-machine">
                {model.machine}
              </h2>
              <p className="board-facts">{model.facts}</p>
            </div>
            {model.link && (
              <div className="board-qr">
                <p>
                  <strong>Photos and details</strong>
                  {model.link.label}
                </p>
                <QrCode value={model.link.url} label={model.link.label} />
              </div>
            )}
          </div>
        </header>

        <dl className="board-summary">
          <div className="board-summary-open" data-board-count="Open">
            <dt>Open</dt>
            <dd>
              {model.open} of {model.total}
            </dd>
          </div>
          {model.counts.map(({ label, value }) => (
            <div key={label} data-board-count={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <div className="board-summary-printed">
            <dt>Printed</dt>
            <dd>{model.printed}</dd>
          </div>
        </dl>

        {model.groups.length === 0 ? (
          <p className="board-none">
            {model.total === 0 ? 'No deviations recorded.' : 'Every deviation is closed.'}
          </p>
        ) : (
          <>
            <p className="board-how">
              Fixed it? Tick the box, sign and date. Then close the deviation in the app, or tell
              the inspector.
            </p>
            {model.groups.map((group) => (
              <GroupTable key={group.resp} group={group} fallbackFooter={fallbackFooter} />
            ))}
          </>
        )}
        {closed > 0 && model.open > 0 && (
          <p className="board-note">
            {closed === 1
              ? '1 deviation is already closed in the app and is not listed.'
              : `${closed} deviations are already closed in the app and are not listed.`}
          </p>
        )}
      </section>

      {model.deviations.kind === 'cards' && (
        <DeviationCards
          cards={model.deviations.cards}
          cardPages={cardPages}
          perPage={deviationsPerPage}
          subject={model.subject}
          imageUrls={images.urls}
          title={model.kind === 'quality' ? QUALITY_DEVIATIONS_TITLE : undefined}
          empty="No open deviations."
          signOff={model.kind === 'quality' ? 'action' : 'closed'}
        />
      )}
    </div>
  );
}

/** One responsible's open deviations; the heading and the column labels repeat on a new page. */
function GroupTable({
  group,
  fallbackFooter,
}: {
  group: BoardGroup;
  fallbackFooter: string | null;
}) {
  const titleId = useId();
  return (
    <table
      className="paper-table board-table"
      data-board-group={group.resp}
      data-unassigned={group.unassigned || undefined}
      aria-labelledby={titleId}
    >
      <colgroup>
        <col className="board-col-done" />
        <col className="board-col-number" />
        <col />
        <col className="board-col-severity" />
        <col className="board-col-sign" />
        <col className="board-col-date" />
      </colgroup>
      <thead>
        <tr className="board-group">
          <th id={titleId} colSpan={6} scope="colgroup">
            {group.resp}
            <span className="board-group-count">{group.rows.length} open</span>
          </th>
        </tr>
        <tr className="paper-columns">
          <th scope="col">Done</th>
          <th scope="col">No.</th>
          <th scope="col">What is wrong</th>
          <th scope="col">Severity</th>
          <th scope="col">Sign</th>
          <th scope="col">Date</th>
        </tr>
      </thead>
      {fallbackFooter && (
        <tfoot className="paper-fallback-footer">
          <tr>
            <td colSpan={6}>{fallbackFooter}</td>
          </tr>
        </tfoot>
      )}
      <tbody>
        {group.rows.map((row) => (
          <tr key={row.number} data-board-row={row.number}>
            <td className="board-done">
              <span className="board-box" aria-hidden="true" />
            </td>
            <td className="board-number">
              <strong>{row.number}</strong>
              <span>{row.ref ? `Row ${row.ref}` : 'Extra finding'}</span>
            </td>
            <td className="board-wrong">
              {row.wrong}
              {row.checkpoint && <span>{row.checkpoint}</span>}
            </td>
            <td className="board-severity">
              <span className="paper-pill" data-severity={row.severity}>
                {SEVERITY_LABELS[row.severity]}
              </span>
            </td>
            <td />
            <td />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

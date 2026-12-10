import { rowLetter, rowRef, sectionNumber, type Section } from '@modig/shared';
import { Info } from 'lucide-react';
import clsx from 'clsx';
import { useState } from 'react';
import { guideRow } from '../../guides/guide';
import { GuideViewer } from '../../guides/GuideViewer';
import type { IssueIndex } from './issues';
import { rowCountText } from './ops';
import {
  GRID,
  HEADER_FILL,
  ISSUE_OUTLINE,
  REF_CELL,
  ROW_CONTROLS,
  ROW_LINE,
  SECTION_HEADER,
  TEXT_CELL,
} from './layout';
import { GuidePictures, IssueNote, guideCountText } from './parts';

type Props = {
  sections: Section[];
  issues: IssueIndex;
};

/**
 * The same sheet without inputs, handles or menus: for inspectors and published revisions. A
 * row's guide icon opens the guide, read-only.
 */
export function ReadOnlyDocument({ sections, issues }: Props) {
  // The row whose guide is open in the viewer.
  const [guideItemId, setGuideItemId] = useState<string | null>(null);
  const viewing = guideItemId === null ? null : guideRow(sections, guideItemId);
  if (sections.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-ink-500">This checklist has no sections.</p>
    );
  }
  return (
    <>
      <Sections sections={sections} issues={issues} onOpenGuide={setGuideItemId} />
      {viewing?.guide && (
        <GuideViewer
          rowRef={viewing.ref}
          rowText={viewing.text}
          guide={viewing.guide}
          onClose={() => setGuideItemId(null)}
        />
      )}
    </>
  );
}

function Sections({
  sections,
  issues,
  onOpenGuide,
}: Props & { onOpenGuide: (itemId: string) => void }) {
  return sections.map((section, index) => {
    const sectionIssues = issues.sections.get(section.id);
    return (
      <div key={section.id} id={`section-${section.id}`} className="mt-10 first:mt-0">
        <div className={clsx(sectionIssues && ISSUE_OUTLINE)}>
          <div className={clsx(GRID, SECTION_HEADER, sectionIssues ? 'bg-inherit' : HEADER_FILL)}>
            <span className={clsx(REF_CELL, 'font-semibold text-ink-900')}>
              {sectionNumber(index)}
            </span>
            <h2
              className={clsx(TEXT_CELL, 'px-2 py-2 text-[0.9375rem] font-semibold text-ink-900')}
            >
              {section.title || <span className="font-normal text-ink-500">Untitled section</span>}
            </h2>
            <span className="col-start-3 row-start-1 hidden px-3 text-xs text-ink-500 tabular-nums @min-[36rem]:inline">
              {rowCountText(section.items.length)}
              {guideCountText(section.items.filter((item) => item.guide).length)}
            </span>
          </div>
          {sectionIssues && <IssueNote id={`issues-${section.id}`} messages={sectionIssues} />}
        </div>
        {section.items.length === 0 ? (
          // Published as a heading for checkpoints still to be written; it keeps its number.
          <p className={clsx(ROW_LINE, 'flex items-center pl-11 text-sm text-ink-500')}>
            No checkpoints in this section yet.
          </p>
        ) : (
          <ol>
            {section.items.map((item, rowIndex) => {
              const itemIssues = issues.items.get(item.id);
              return (
                <li
                  key={item.id}
                  id={`row-${item.id}`}
                  className={clsx(itemIssues && ISSUE_OUTLINE)}
                >
                  <div className={clsx(GRID, ROW_LINE)}>
                    <span className={clsx(REF_CELL, 'leading-12 text-ink-500')}>
                      {rowLetter(rowIndex)}
                    </span>
                    <div className={TEXT_CELL}>
                      <p className="px-2 py-3 text-sm leading-6 wrap-break-word text-ink-900">
                        {item.text || <span className="text-ink-500">Empty row</span>}
                      </p>
                      {item.guide?.description && (
                        <p className="-mt-2 mb-2 flex items-start gap-1.5 px-2 text-xs leading-5 text-ink-500">
                          <Info size={13} aria-hidden="true" className="mt-[3px] shrink-0" />
                          <span className="line-clamp-1 min-w-0">{item.guide.description}</span>
                        </p>
                      )}
                    </div>
                    <div className={clsx(ROW_CONTROLS, 'pt-1 pr-1')}>
                      <GuidePictures
                        guide={item.guide}
                        label={`Guide for row ${rowRef(index, rowIndex)}`}
                        onOpen={() => onOpenGuide(item.id)}
                      />
                    </div>
                  </div>
                  {itemIssues && <IssueNote id={`issues-${item.id}`} messages={itemIssues} />}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    );
  });
}

import clsx from 'clsx';
import { ImageOff, LayoutTemplate, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useImageUrl } from '../../lib/images';

/** A grid of machine cards: two beside each other on a tablet, three on a wide screen. */
export function MachineCards({ children }: { children: ReactNode }) {
  return <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</ul>;
}

type CardProps = {
  /** Where the whole card leads. */
  href: string;
  /** The machine's name, the card's heading and link. */
  name: string;
  /** Its machine model, under the name. */
  model: string;
  /** The machine template's cover photo, if it has one. */
  coverImageId: string | undefined;
  /** What it holds, as badges. */
  badges: ReactNode;
  /** The lines along the bottom: "Assembly: Base frame, Gantry", "Last edited: …". */
  facts: { label: string; value: string; title?: string | undefined }[];
};

/**
 * A machine as a card with its cover photo: on the Templates page what its template holds, on the
 * Instructions page its assembly instructions. The whole card opens it.
 *
 * Every card spans four rows of the list's grid (photo, name and model, what it holds as badges,
 * the facts) and lays its parts on them (a subgrid), so across a row of cards each part starts at
 * the same height: a name on two lines or badges that wrap move the line below them in every card
 * of the row, and the footers line up at the bottom.
 */
export function MachineCard({ href, name, model, coverImageId, badges, facts }: CardProps) {
  return (
    <li
      // The name's link covers the card; the outline shows where keyboard focus is.
      className="relative row-span-4 grid grid-rows-subgrid gap-y-0 overflow-hidden rounded-lg border border-ink-200 bg-surface shadow-xs outline-brand-600 transition-colors hover:border-ink-300 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2"
    >
      <Cover imageId={coverImageId} />
      <div className="min-w-0 px-4 pt-3.5">
        <h2 className="text-sm font-semibold text-ink-900">
          <Link to={href} className="outline-none after:absolute after:inset-0">
            {name}
          </Link>
        </h2>
        <p className="mt-0.5 truncate text-sm text-ink-600">{model}</p>
      </div>
      <div className="flex flex-wrap content-start gap-1.5 px-4 pt-3 pb-4">{badges}</div>
      <dl className="mx-4 grid grid-cols-[auto_minmax(0,1fr)] content-end gap-x-3 gap-y-1 border-t border-ink-100 py-3 text-xs">
        {facts.map(({ label, value, title }) => (
          // A fragment per fact: the terms and their values share the list's two columns.
          <div key={label} className="contents">
            <dt className="text-ink-500">{label}</dt>
            <dd className="truncate text-ink-800" title={title ?? value}>
              {value || '–'}
            </dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

/**
 * The cover photo, or a neutral placeholder without one, in a frame of one shape for every card
 * (16:10, as product renders are mostly wide), so photos of any proportions take the same height.
 * The photo is fitted whole and centred, with even room around it.
 *
 * Renders come on white. The frame is a light panel the photo is multiplied onto, so a white
 * background takes the panel's colour and the photo seems printed on it rather than pasted in:
 * near-white ink-50 in the light theme, and in the dark theme a light grey (ink-800 there), a
 * mat inset in the card that doesn't glare as pure white would. Without a photo the frame stays
 * quiet in the card's own greys. Decorative: the name says it all.
 */
function Cover({ imageId }: { imageId: string | undefined }) {
  const url = useImageUrl(imageId);
  const photo = imageId ? url.data : undefined;
  return (
    <div className="px-2 pt-2">
      <div
        className={clsx(
          'relative isolate flex aspect-[16/10] items-center justify-center overflow-hidden rounded-md ring-1 ring-inset',
          photo
            ? 'bg-ink-50 ring-ink-200 dark:bg-ink-800 dark:ring-ink-600'
            : 'bg-ink-50 text-ink-400 ring-ink-200',
        )}
      >
        {!imageId ? (
          <LayoutTemplate size={28} strokeWidth={1.5} aria-hidden="true" />
        ) : photo ? (
          <img
            src={photo}
            loading="lazy"
            decoding="async"
            alt=""
            className="absolute inset-0 size-full object-contain p-4 mix-blend-multiply"
          />
        ) : url.isError ? (
          <ImageOff size={24} strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <LoaderCircle size={20} aria-hidden="true" className="animate-spin" />
        )}
      </div>
    </div>
  );
}

/** The machine's cover, small, on the same light mat as on the cards. Decorative. */
export function CoverThumbnail({ imageId }: { imageId: string }) {
  const url = useImageUrl(imageId);
  return (
    <div className="relative isolate flex aspect-[16/10] w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-ink-50 ring-1 ring-ink-200 ring-inset sm:w-24 dark:bg-ink-800 dark:ring-ink-600">
      {url.data ? (
        <img
          src={url.data}
          loading="lazy"
          decoding="async"
          alt=""
          className="absolute inset-0 size-full object-contain p-1.5 mix-blend-multiply"
        />
      ) : (
        !url.isError && (
          <LoaderCircle size={16} aria-hidden="true" className="animate-spin text-ink-400" />
        )
      )}
    </div>
  );
}

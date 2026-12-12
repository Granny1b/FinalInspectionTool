import { GENERAL_LABEL, type MachineModel, type TemplateDraftInput } from '@modig/shared';
import clsx from 'clsx';
import { memo, useId } from 'react';
import { Field, INPUT } from '../../components/Field';
import { PhotoField } from '../../components/PhotoField';

/** The name input of a template, and of an assembly instruction (publish problems jump there). */
export const TEMPLATE_NAME_ID = 'template-name';

type Props = {
  name: string;
  /** None for a general card: it stays general. */
  modelCode: string | undefined;
  coverImageId: string | undefined;
  models: MachineModel[] | undefined;
  /** Models another template already uses (one template per model). */
  takenModels: ReadonlySet<string>;
  onChange: (patch: Partial<TemplateDraftInput>) => void;
  /** A cover photo upload has started; the promise settles once it is in the draft (or failed). */
  onUpload: (upload: Promise<void>) => void;
};

/**
 * A machine template's own fields, on its landing page: its picture, its name and its machine
 * model (a general card's is "General", and can't be changed). They belong to the template, not to
 * anything published under it, and are in effect as they are saved. Memoised: the editor
 * re-renders on every keystroke.
 */
export const TemplateSettingsCard = memo(function TemplateSettingsCard({
  name,
  modelCode,
  coverImageId,
  models,
  takenModels,
  onChange,
  onUpload,
}: Props) {
  const titleId = useId();
  // The saved model may have been removed from the settings since; keep it selectable.
  const options =
    modelCode === undefined
      ? []
      : models && !models.some((model) => model.code === modelCode)
        ? [...models, { code: modelCode, name: `${modelCode} (not in the settings)` }]
        : (models ?? [{ code: modelCode, name: modelCode }]);

  return (
    <section aria-labelledby={titleId} className="rounded-lg border border-ink-200 bg-surface">
      {/* The app's card header, as on the cards of what is kept under the template. */}
      <div className="border-b border-ink-200 px-5 py-3.5">
        <h2 id={titleId} className="text-sm font-semibold text-ink-900">
          {modelCode === undefined ? 'General card' : 'Machine template'}
        </h2>
      </div>
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 p-5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
        <PhotoField
          imageId={coverImageId}
          noun="cover photo"
          labels={{ add: 'Add cover photo', replace: 'Replace', remove: 'Remove' }}
          onChange={(imageId) => onChange({ coverImageId: imageId })}
          onUpload={onUpload}
        />
        <div className="space-y-4">
          <Field
            id={TEMPLATE_NAME_ID}
            label="Template name"
            hint="What the template is called in lists. The documents under it have names of their own."
          >
            {(control) => (
              <input
                {...control}
                maxLength={200}
                value={name}
                onChange={(event) => onChange({ name: event.target.value })}
                className={clsx(INPUT, 'h-9')}
              />
            )}
          </Field>
          <Field label="Machine model">
            {(control) =>
              modelCode === undefined ? (
                // A general card is no model's, and stays so.
                <select {...control} disabled value="" className={clsx(INPUT, 'h-9')}>
                  <option value="">{GENERAL_LABEL}</option>
                </select>
              ) : (
                <select
                  {...control}
                  value={modelCode}
                  onChange={(event) => onChange({ modelCode: event.target.value })}
                  className={clsx(INPUT, 'h-9')}
                >
                  {options.map((model) => {
                    const taken = model.code !== modelCode && takenModels.has(model.code);
                    return (
                      <option key={model.code} value={model.code} disabled={taken}>
                        {model.name}
                        {taken ? ' – has its own template' : ''}
                      </option>
                    );
                  })}
                </select>
              )
            }
          </Field>
        </div>
      </div>
    </section>
  );
});

import { finalInspectionTitle } from '@modig/shared';
import clsx from 'clsx';
import { Field, INPUT } from '../../components/Field';
import { sameFinalInspectionName } from './names';

type Props = {
  name: string;
  onChange: (name: string) => void;
  /** The machine template's other final inspections, to say when the name is already in use. */
  taken: readonly { name: string }[];
};

/**
 * A new final inspection's name: what sets it apart from the machine template's others, "Start-up"
 * or the machine's own name when it is the only one. The final inspection is called after it,
 * "Final inspection – Start-up", which the hint shows while the name is typed.
 */
export function NameField({ name, onChange, taken }: Props) {
  const typed = name.trim();
  const same = typed !== '' && taken.some((other) => sameFinalInspectionName(other.name, typed));
  return (
    <Field
      label="Name"
      hint={
        same
          ? 'This machine template already has a final inspection with this name.'
          : typed
            ? `It is called “${finalInspectionTitle(typed)}”.`
            : 'What it covers, e.g. Start-up, or the machine’s name.'
      }
    >
      {(control) => (
        <input
          {...control}
          required
          maxLength={200}
          value={name}
          onChange={(event) => onChange(event.target.value)}
          className={clsx(INPUT, 'h-9')}
        />
      )}
    </Field>
  );
}

import { formatMinutes } from '@modig/shared';
import { formatDate } from '../../lib/format';
import { usePersonName } from '../../lib/usePeople';
import { Badge } from '../templates/Badge';
import { MachineCard, MachineCards } from '../templates/MachineCards';
import {
  CELL,
  CountCell,
  EditedCell,
  FROM_SM,
  MachineRow,
  MachineTable,
} from '../templates/MachineTable';
import { assemblyModelHref } from '../templates/queries';
import {
  instructionCountText,
  machineInstructionNames,
  stepCountText,
  type InstructionMachine,
} from './machines';

type Props = {
  /** The machines with instructions to read. */
  machines: InstructionMachine[];
};

const NUMBER = `${CELL} ${FROM_SM} text-right whitespace-nowrap text-ink-700 tabular-nums`;

/**
 * One row per machine, as the Templates page's list: its name and model, its instructions (how
 * many, and their names), their steps and time together, and the last edit. The whole row opens
 * the machine's instructions.
 */
export function InstructionMachineList({ machines }: Props) {
  const personName = usePersonName();
  return (
    <MachineTable
      columns={[
        { label: 'Machine' },
        { label: 'Machine model' },
        { label: 'Instructions' },
        { label: 'Steps', from: 'sm', numeric: true },
        { label: 'Time', from: 'sm', numeric: true },
        { label: 'Last edited', from: 'md' },
      ]}
    >
      {machines.map((machine) => (
        <MachineRow
          key={machine.modelCode}
          href={assemblyModelHref(machine.modelCode)}
          name={machine.name}
          model={machine.modelName}
        >
          <CountCell
            count={machine.instructions.length}
            names={machineInstructionNames(machine)}
            always
          />
          <td className={NUMBER}>{machine.steps}</td>
          <td className={NUMBER}>{formatMinutes(machine.minutes)}</td>
          <EditedCell
            date={formatDate(machine.updatedAt)}
            by={personName(machine.updatedBy)}
            email={machine.updatedBy}
          />
        </MachineRow>
      ))}
    </MachineTable>
  );
}

/**
 * The machines as cards with their cover photos, as the Templates page's cards: the name and
 * model, how much there is to read as badges, the instructions' names and the last edit.
 */
export function InstructionMachineCards({ machines }: Props) {
  const personName = usePersonName();
  return (
    <MachineCards>
      {machines.map((machine) => (
        <MachineCard
          key={machine.modelCode}
          href={assemblyModelHref(machine.modelCode)}
          name={machine.name}
          model={machine.modelName}
          coverImageId={machine.coverImageId}
          badges={
            <>
              <Badge tone="brand">{instructionCountText(machine.instructions.length)}</Badge>
              <Badge>{stepCountText(machine.steps)}</Badge>
              {machine.minutes > 0 && <Badge>{formatMinutes(machine.minutes)}</Badge>}
            </>
          }
          facts={[
            { label: 'Instructions', value: machineInstructionNames(machine) },
            {
              label: 'Last edited',
              value: `${formatDate(machine.updatedAt)} · ${personName(machine.updatedBy)}`,
              title: machine.updatedBy,
            },
          ]}
        />
      ))}
    </MachineCards>
  );
}

import { PLAY_UNITS, type PlayUnit } from '../types/play';
import { Choice } from './controls';

const OPTIONS = PLAY_UNITS.map((u) => [u.id, u.label] as const);

/** Offense / Defense / Special Teams switch, shared by the play picker and the playbook. */
export function UnitTabs(props: { value: PlayUnit; onChange: (unit: PlayUnit) => void; label: string }) {
  return <Choice {...props} options={OPTIONS} />;
}

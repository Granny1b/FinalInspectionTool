import { TabCount, TabLink, TabLinks } from '../../components/TabLinks';

/**
 * The Machines page's two views: the list the machines are opened from, and the dashboard of how
 * far each has come. `count` is how many machines there are (null while that is not known).
 */
export function MachinesTabs({
  current,
  count,
}: {
  current: 'list' | 'dashboard';
  count: number | null;
}) {
  return (
    <TabLinks label="Machine views" className="-mt-3 mb-6">
      <TabLink to="/machines" current={current === 'list'}>
        List <TabCount count={count} />
      </TabLink>
      <TabLink to="/machines/dashboard" current={current === 'dashboard'}>
        Dashboard
      </TabLink>
    </TabLinks>
  );
}

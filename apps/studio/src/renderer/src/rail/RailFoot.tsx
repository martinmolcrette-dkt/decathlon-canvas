import { RailHelp } from './RailHelp.js';
import { RailRegistryAuth } from './RailRegistryAuth.js';

export function RailFoot(): React.JSX.Element {
  return (
    <>
      <RailRegistryAuth />
      <RailHelp />
    </>
  );
}

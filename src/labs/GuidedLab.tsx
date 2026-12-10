import LabRunner from './LabRunner';
import { labById } from './registry';

export default function GuidedLab({ id }: { id: string }) {
  const lab = labById(id);
  if (!lab) return <div className="page-head"><h1>Lab not found</h1><p><a href="#/build">See all labs</a></p></div>;
  return <LabRunner key={lab.id} lab={lab} />;
}

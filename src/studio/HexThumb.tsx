import { useEffect, useState } from 'react';
import { hexapod } from './projects/hexapod';
import { projectThumb } from './Viewer';
export default function HexThumb() {
  const [u, setU] = useState('');
  useEffect(() => { const h = setTimeout(() => setU(projectThumb(hexapod)), 60); return () => clearTimeout(h); }, []);
  return u ? <img src={u} alt="" /> : <div className="ov-ph" />;
}

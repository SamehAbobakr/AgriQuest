import { useEffect, useRef } from 'react';
import orbitLogo from '../assets/qestolabx-orbit.webp';
import './auth-orbit.css';

export default function AuthOrbitVisual() {
  const panel = useRef(null);

  useEffect(() => {
    const element = panel.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointer = window.matchMedia('(pointer: fine)');
    let frame = 0;
    let x = 0, y = 0, targetX = 0, targetY = 0;

    function animate() {
      x += (targetX - x) * 0.09;
      y += (targetY - y) * 0.09;
      element.style.setProperty('--orbit-x', String(x));
      element.style.setProperty('--orbit-y', String(y));
      if (Math.abs(targetX - x) + Math.abs(targetY - y) > 0.001) {
        frame = requestAnimationFrame(animate);
      } else {
        frame = 0;
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(animate);
    }
    function move(event) {
      if (reduced.matches || !finePointer.matches) return;
      const rect = element.getBoundingClientRect();
      targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      element.style.setProperty('--light-x', ((targetX + 1) * 50) + '%');
      element.style.setProperty('--light-y', ((targetY + 1) * 50) + '%');
      schedule();
    }
    function reset() {
      targetX = 0;
      targetY = 0;
      element.style.setProperty('--light-x', '50%');
      element.style.setProperty('--light-y', '50%');
      schedule();
    }
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerleave', reset);
    reduced.addEventListener('change', reset);
    return () => {
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerleave', reset);
      reduced.removeEventListener('change', reset);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <aside ref={panel} className="auth-visual auth-orbit" aria-label="QestoLabX">
      <div className="auth-orbit-light" aria-hidden="true" />
      <div className="auth-orbit-scene">
        <img src={orbitLogo} alt="شعار QestoLabX المداري" fetchPriority="high" />
      </div>
    </aside>
  );
}

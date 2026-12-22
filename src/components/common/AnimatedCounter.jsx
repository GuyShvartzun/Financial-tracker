import React, { useState, useEffect, useRef } from 'react';
import { fmtILS } from '../../utils/formatters';

export default function AnimatedCounter({ 
  value = 0, 
  formatter = fmtILS, 
  isPrivacyMode = false, 
  duration = 600,
  className = "" 
}) {
  const numericTarget = typeof value === 'number' ? value : parseFloat(value) || 0;
  const [displayValue, setDisplayValue] = useState(numericTarget);
  const currentValueRef = useRef(numericTarget);
  const animFrameRef = useRef(null);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // If privacy mode is on, reduced motion is preferred, or rAF unavailable
    if (isPrivacyMode || prefersReducedMotion || duration <= 0 || typeof window === 'undefined' || !window.requestAnimationFrame) {
      currentValueRef.current = numericTarget;
      setDisplayValue(numericTarget);
      return;
    }

    const startVal = currentValueRef.current ?? 0;
    if (startVal === numericTarget) {
      setDisplayValue(numericTarget);
      return;
    }

    const startTime = performance.now();

    const animate = (currentTime) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Cubic ease-out curve
      const ease = 1 - Math.pow(1 - progress, 3);
      const current = startVal + (numericTarget - startVal) * ease;

      currentValueRef.current = current;
      setDisplayValue(current);

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(animate);
      } else {
        currentValueRef.current = numericTarget;
        setDisplayValue(numericTarget);
      }
    };

    animFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [numericTarget, duration, isPrivacyMode]);

  return (
    <span className={className}>
      {formatter(displayValue, isPrivacyMode)}
    </span>
  );
}

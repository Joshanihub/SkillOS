/**
 * BuddyAnimations - Utility module for interactive buddy movement and effects
 * Provides bezier movement helpers, confetti particles, and smooth transitions
 */

export interface AnimationConfig {
  duration?: number;
  easing?: string | ((t: number) => number);
  delay?: number;
  onComplete?: () => void;
}

export interface Position {
  x: number;
  y: number;
}

export interface ParticleConfig {
  count?: number;
  colors?: string[];
  size?: { min: number; max: number };
  velocity?: { min: number; max: number };
  gravity?: number;
  duration?: number;
}

// Easing functions for smooth animations
export const EASING_FUNCTIONS = {
  linear: (t: number) => t,
  easeInQuad: (t: number) => t * t,
  easeOutQuad: (t: number) => t * (2 - t),
  easeInOutQuad: (t: number) => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t,
  easeInCubic: (t: number) => t * t * t,
  easeOutCubic: (t: number) => (--t) * t * t + 1,
  easeInOutCubic: (t: number) => t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1,
  bounce: (t: number) => {
    if (t < 1 / 2.75) {
      return 7.5625 * t * t;
    } else if (t < 2 / 2.75) {
      return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75;
    } else if (t < 2.5 / 2.75) {
      return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375;
    } else {
      return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
    }
  }
} as const;

/**
 * Animate element from current position to target with bezier curve
 */
export function animateToPosition(
  element: HTMLElement,
  targetPosition: Position,
  config: AnimationConfig = {}
): Promise<void> {
  return new Promise((resolve) => {
    const {
      duration = 800,
      easing = EASING_FUNCTIONS.easeInOutCubic,
      delay = 0,
      onComplete
    } = config;

    const startTime = performance.now() + delay;
    const startPos = {
      x: parseFloat(element.style.left) || 0,
      y: parseFloat(element.style.top) || 0
    };

    const easingFn = typeof easing === 'string' 
      ? EASING_FUNCTIONS[easing as keyof typeof EASING_FUNCTIONS] || EASING_FUNCTIONS.linear
      : easing;

    function animate(currentTime: number) {
      const elapsed = currentTime - startTime;
      
      if (elapsed < 0) {
        requestAnimationFrame(animate);
        return;
      }

      const progress = Math.min(elapsed / duration, 1);
      const easedProgress = easingFn(progress);

      const currentX = startPos.x + (targetPosition.x - startPos.x) * easedProgress;
      const currentY = startPos.y + (targetPosition.y - startPos.y) * easedProgress;

      element.style.left = `${currentX}px`;
      element.style.top = `${currentY}px`;

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        onComplete?.();
        resolve();
      }
    }

    requestAnimationFrame(animate);
  });
}

/**
 * Create bezier curve path between two points with control points
 */
export function createBezierPath(
  start: Position,
  end: Position,
  controlPoint1?: Position,
  controlPoint2?: Position
): Position[] {
  const cp1 = controlPoint1 || {
    x: start.x + (end.x - start.x) * 0.25,
    y: start.y - 50 // Arc upward
  };
  
  const cp2 = controlPoint2 || {
    x: start.x + (end.x - start.x) * 0.75,
    y: end.y - 30
  };

  const points: Position[] = [];
  const steps = 50;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = bezierPoint(t, start.x, cp1.x, cp2.x, end.x);
    const y = bezierPoint(t, start.y, cp1.y, cp2.y, end.y);
    points.push({ x, y });
  }

  return points;
}

/**
 * Calculate point on cubic bezier curve
 */
function bezierPoint(t: number, p0: number, p1: number, p2: number, p3: number): number {
  const oneMinusT = 1 - t;
  return (
    oneMinusT ** 3 * p0 +
    3 * oneMinusT ** 2 * t * p1 +
    3 * oneMinusT * t ** 2 * p2 +
    t ** 3 * p3
  );
}

/**
 * Animate element along bezier path
 */
export function animateAlongBezierPath(
  element: HTMLElement,
  start: Position,
  end: Position,
  config: AnimationConfig & {
    controlPoint1?: Position;
    controlPoint2?: Position;
  } = {}
): Promise<void> {
  return new Promise((resolve) => {
    const {
      duration = 1200,
      easing = EASING_FUNCTIONS.easeInOutCubic,
      delay = 0,
      controlPoint1,
      controlPoint2,
      onComplete
    } = config;

    const path = createBezierPath(start, end, controlPoint1, controlPoint2);
    const startTime = performance.now() + delay;

    const easingFn = typeof easing === 'string' 
      ? EASING_FUNCTIONS[easing as keyof typeof EASING_FUNCTIONS] || EASING_FUNCTIONS.linear
      : easing;

    function animate(currentTime: number) {
      const elapsed = currentTime - startTime;
      
      if (elapsed < 0) {
        requestAnimationFrame(animate);
        return;
      }

      const progress = Math.min(elapsed / duration, 1);
      const easedProgress = easingFn(progress);
      const pathIndex = Math.floor(easedProgress * (path.length - 1));
      const currentPos = path[pathIndex];

      if (currentPos) {
        element.style.left = `${currentPos.x}px`;
        element.style.top = `${currentPos.y}px`;
      }

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        onComplete?.();
        resolve();
      }
    }

    requestAnimationFrame(animate);
  });
}

/**
 * Create CSS-based confetti particle system
 */
export function createConfettiEffect(
  container: HTMLElement,
  config: ParticleConfig = {}
): void {
  const {
    count = 50,
    colors = ['#4ade80', '#60a5fa', '#f472b6', '#fbbf24', '#a78bfa'],
    size = { min: 4, max: 8 },
    velocity = { min: 100, max: 300 },
    gravity = 500,
    duration = 3000
  } = config;

  const particles: HTMLElement[] = [];

  for (let i = 0; i < count; i++) {
    const particle = document.createElement('div');
    const particleSize = Math.random() * (size.max - size.min) + size.min;
    const color = colors[Math.floor(Math.random() * colors.length)];
    
    particle.style.cssText = `
      position: absolute;
      width: ${particleSize}px;
      height: ${particleSize}px;
      background-color: ${color};
      border-radius: 50%;
      pointer-events: none;
      z-index: 9999;
    `;

    // Initial position at top of container
    const startX = Math.random() * container.offsetWidth;
    particle.style.left = `${startX}px`;
    particle.style.top = '0px';

    container.appendChild(particle);
    particles.push(particle);

    // Animate particle
    animateParticle(particle, {
      velocity: Math.random() * (velocity.max - velocity.min) + velocity.min,
      angle: Math.random() * Math.PI * 2,
      gravity,
      duration
    });
  }

  // Clean up particles after animation
  setTimeout(() => {
    particles.forEach(particle => {
      if (particle.parentNode) {
        particle.parentNode.removeChild(particle);
      }
    });
  }, duration);
}

/**
 * Animate individual confetti particle with physics
 */
function animateParticle(
  particle: HTMLElement,
  config: {
    velocity: number;
    angle: number;
    gravity: number;
    duration: number;
  }
): void {
  const { velocity, angle, gravity, duration } = config;
  const startTime = performance.now();
  
  const velocityX = Math.cos(angle) * velocity;
  const velocityY = Math.sin(angle) * velocity;
  
  const startX = parseFloat(particle.style.left);
  const startY = parseFloat(particle.style.top);

  function animate(currentTime: number) {
    const elapsed = (currentTime - startTime) / 1000; // Convert to seconds
    
    if (elapsed * 1000 > duration) {
      return; // Animation complete
    }

    const x = startX + velocityX * elapsed;
    const y = startY + velocityY * elapsed + 0.5 * gravity * elapsed * elapsed;

    particle.style.left = `${x}px`;
    particle.style.top = `${y}px`;
    
    // Fade out over time
    const opacity = Math.max(0, 1 - elapsed / (duration / 1000));
    particle.style.opacity = opacity.toString();

    requestAnimationFrame(animate);
  }

  requestAnimationFrame(animate);
}

/**
 * Add bounce animation to element
 */
export function addBounceAnimation(element: HTMLElement, config: AnimationConfig = {}): void {
  const { duration = 600, delay = 0 } = config;
  
  element.style.animation = `buddyBounce ${duration}ms ease-in-out ${delay}ms infinite`;
  
  // Add keyframes if not already present
  if (!document.querySelector('#buddy-animations-styles')) {
    const styles = document.createElement('style');
    styles.id = 'buddy-animations-styles';
    styles.textContent = `
      @keyframes buddyBounce {
        0%, 100% {
          transform: translateY(0);
        }
        50% {
          transform: translateY(-10px);
        }
      }
      
      @keyframes buddyPulse {
        0%, 100% {
          transform: scale(1);
          opacity: 1;
        }
        50% {
          transform: scale(1.1);
          opacity: 0.8;
        }
      }
      
      @keyframes buddyWiggle {
        0%, 100% {
          transform: rotate(0deg);
        }
        25% {
          transform: rotate(-5deg);
        }
        75% {
          transform: rotate(5deg);
        }
      }
      
      @keyframes buddyCelebration {
        0% {
          transform: scale(1) rotate(0deg);
        }
        25% {
          transform: scale(1.2) rotate(-10deg);
        }
        50% {
          transform: scale(1.3) rotate(10deg);
        }
        75% {
          transform: scale(1.2) rotate(-10deg);
        }
        100% {
          transform: scale(1) rotate(0deg);
        }
      }
    `;
    document.head.appendChild(styles);
  }
}

/**
 * Add pulse animation to element
 */
export function addPulseAnimation(element: HTMLElement, config: AnimationConfig = {}): void {
  const { duration = 1000, delay = 0 } = config;
  element.style.animation = `buddyPulse ${duration}ms ease-in-out ${delay}ms infinite`;
}

/**
 * Add celebration animation to element
 */
export function addCelebrationAnimation(element: HTMLElement, config: AnimationConfig = {}): void {
  const { duration = 800, delay = 0, onComplete } = config;
  
  element.style.animation = `buddyCelebration ${duration}ms ease-in-out ${delay}ms`;
  
  if (onComplete) {
    setTimeout(() => {
      onComplete();
      element.style.animation = ''; // Clear animation
    }, duration + delay);
  }
}

/**
 * Remove all animations from element
 */
export function clearAnimations(element: HTMLElement): void {
  element.style.animation = '';
}

/**
 * Utility to get element center position
 */
export function getElementCenter(element: HTMLElement): Position {
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2
  };
}

/**
 * Utility to check if position is within viewport
 */
export function isInViewport(position: Position, margin = 50): boolean {
  return (
    position.x >= margin &&
    position.y >= margin &&
    position.x <= window.innerWidth - margin &&
    position.y <= window.innerHeight - margin
  );
}
/**
 * The note a tour pins beside each part of the page: cream paper held up by a red pin, a
 * typed heading, what the part does, a dot for each stop, and Back, Skip and Next buttons.
 * react-joyride places it and tells it what each button does.
 */
import { useId } from 'react';
import type { TooltipRenderProps } from 'react-joyride';
import styles from './Tour.module.css';

/** The note for the tour's current stop. */
export function TourNote({
  step,
  index,
  size,
  isLastStep,
  tooltipProps,
  backProps,
  skipProps,
  primaryProps,
}: TooltipRenderProps) {
  const titleId = useId();
  const bodyId = useId();

  return (
    <div
      {...tooltipProps}
      className={styles.note}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
    >
      <h2 id={titleId} className={styles.title}>
        {step.title}
      </h2>
      <div id={bodyId} className={styles.body}>
        {step.content}
      </div>
      <div className={styles.footer}>
        <span className={styles.dots} role="img" aria-label={`Step ${index + 1} of ${size}`}>
          {Array.from({ length: size }, (_, stop) => (
            <span key={stop} className={stop === index ? styles.here : undefined} />
          ))}
        </span>
        {index > 0 && (
          <button
            type="button"
            className={styles.quiet}
            data-action={backProps['data-action']}
            onClick={backProps.onClick}
          >
            {backProps['aria-label']}
          </button>
        )}
        {!isLastStep && (
          <button
            type="button"
            className={styles.quiet}
            data-action={skipProps['data-action']}
            onClick={skipProps.onClick}
          >
            {skipProps['aria-label']}
          </button>
        )}
        <button
          type="button"
          className={styles.next}
          data-action={primaryProps['data-action']}
          onClick={primaryProps.onClick}
        >
          {primaryProps['aria-label']}
        </button>
      </div>
    </div>
  );
}

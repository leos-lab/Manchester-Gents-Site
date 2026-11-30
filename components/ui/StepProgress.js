import styles from './StepProgress.module.css';

// Where someone is in a short flow: a bar in segments, then "Step 2 of 3: …".
// step (1-based), total, title (this step's name, optional)
// Optional, for a flow where the line is the step's heading:
//   next      the next step's name: "Step 1 of 4: About you. Next: photos."
//   as        the line's element (default 'p'; 'h2' when it heads the step)
//   id        the line's id (to move focus to it; it gets tabIndex -1)
//   label     names the bar as a progress bar for screen readers
export default function StepProgress({ step, total, title, next, as: Line = 'p', id, label, className }) {
  const words = next ? `${title ? `: ${title}` : ''}. Next: ${next}.` : title ? `: ${title}` : '';
  return (
    <div className={className}>
      <div
        className={styles.bar}
        {...(label
          ? {
              role: 'progressbar',
              'aria-label': label,
              'aria-valuemin': 1,
              'aria-valuemax': total,
              'aria-valuenow': step,
              'aria-valuetext': `Step ${step} of ${total}${title ? `: ${title}` : ''}`
            }
          : { 'aria-hidden': true })}
      >
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i < step ? styles.done : undefined} />
        ))}
      </div>
      <Line id={id} tabIndex={id ? -1 : undefined} className={styles.line}>
        Step {step} of {total}
        {words}
      </Line>
    </div>
  );
}

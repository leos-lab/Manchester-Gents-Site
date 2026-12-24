import nextVitals from 'eslint-config-next/core-web-vitals';

export default [
  ...nextVitals,
  {
    // New with Next 16: advice for the React Compiler, which this site doesn't
    // use. Off to keep the standard as it was; worth going through one day.
    rules: Object.fromEntries(
      ['error-boundaries', 'immutability', 'preserve-manual-memoization', 'purity', 'refs', 'set-state-in-effect'].map((r) => [`react-hooks/${r}`, 'off'])
    )
  }
];

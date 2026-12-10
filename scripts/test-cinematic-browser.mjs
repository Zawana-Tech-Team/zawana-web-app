// Keep the established CI command while verifying the replacement photography homepage.
process.env.RESPONSIVE_QA_URL ||= process.env.CINEMATIC_QA_URL || '';
process.env.RESPONSIVE_QA_VIEWPORTS ||= JSON.stringify([[390,844],[768,1024],[1440,900]]);
await import('./test-responsive-browser.mjs');

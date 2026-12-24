/* ===== Boot =====
   APP_VERSION and the file name move together (Champions Deck's rule): a feature bumps the
   minor digit, a fix the third. "Save a copy" keeps the version; it only refreshes the data. */
const APP_VERSION = '4.1.2';

async function mxBoot() {
  mxRestore();
  mxLoad();
  $('suite').innerHTML = suiteHTML();
  mxRoute();
  $('appVer').textContent = 'v' + APP_VERSION + (CDEnv.dev ? ' dev' : '');
  render();
  MX.stored = await mxLoadStored();
  await mxMineLoad();
  mxLoad(); render();
  /* ?nolive opens without fetching (testing, or a metered connection). */
  const off = /[?&]nolive\b/.test(location.search);
  if (S.sync.auto && !off && navigator.onLine !== false && MX_JOBS.some(mxJobStale)) setTimeout(() => mxSyncAll(), 1200);
}
/* The first render waits for the whole script, so every table below this line exists. */
setTimeout(mxBoot, 0);


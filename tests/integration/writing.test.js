import { describe, it, expect } from 'vitest';
import { mountPopup, flush, el } from '../helpers/mount.js';
import { DEFAULT_SETTINGS } from '../helpers/tauri.js';

const TEXT = 'You can explanin in portuguese please?';
const CHECK = {
  corrected: 'You can explain in Portuguese please?',
  issues: [
    { original: 'explanin', replacement: 'explain', message: 'Possible spelling mistake found.', at: 8 },
    { original: 'portuguese', replacement: 'Portuguese', message: 'Possible spelling mistake found.', at: 19 }
  ]
};
const enabled = (overrides = {}) => ({
  get_settings: () => ({ ...structuredClone(DEFAULT_SETTINGS), checkWriting: true }),
  check_writing: ({ text }) => (text === TEXT ? CHECK : { corrected: text, issues: [] }),
  ...overrides
});

async function translate(text = TEXT) {
  el('src').value = text;
  el('btnTranslate').click();
  await flush();
}

describe('writing suggestions', () => {
  it('shows the corrected sentence and each mistake', async () => {
    const mock = await mountPopup(enabled());
    await translate();

    expect(mock.callsFor('check_writing')[0].args).toEqual({ text: TEXT, source: 'PT' });
    expect(el('writingCard').hidden).toBe(false);
    expect(el('writingCorrected').textContent).toBe(CHECK.corrected);
    expect([...el('writingCorrected').querySelectorAll('mark')].map((node) => node.textContent))
      .toEqual(['explain', 'Portuguese']);
    expect(el('writingIssues').children[0].textContent).toContain('explanin → explain');
  });

  it('applies the correction and translates again', async () => {
    const mock = await mountPopup(enabled());
    await translate();
    el('btnUseCorrection').click();
    await flush();

    expect(el('src').value).toBe(CHECK.corrected);
    expect(mock.callsFor('translate').at(-1).args.text).toBe(CHECK.corrected);
    expect(el('writingCard').hidden).toBe(true);
  });

  it('stays out of the way when there is nothing to correct, and goes away on edit', async () => {
    await mountPopup(enabled());
    await translate('All good');
    expect(el('writingCard').hidden).toBe(true);

    await translate();
    el('src').value = 'edited';
    el('src').dispatchEvent(new Event('input'));
    expect(el('writingCard').hidden).toBe(true);
  });

  it('drops a check that arrives after the text changed', async () => {
    let resolve;
    await mountPopup(enabled({ check_writing: () => new Promise((done) => { resolve = done; }) }));
    await translate();
    el('src').value = 'edited';
    el('src').dispatchEvent(new Event('input'));
    resolve(CHECK);
    await flush();
    expect(el('writingCard').hidden).toBe(true);
  });

  it('keeps the translation when the check fails', async () => {
    await mountPopup(enabled({ check_writing: () => { throw 'writing_error: offline'; } }));
    await translate();
    expect(el('out').textContent).toBe('translated: ' + TEXT);
    expect(el('writingError').hidden).toBe(false);
    expect(el('status').textContent).toBe('');
  });

  it('sends nothing until the offer is accepted, then checks the current text', async () => {
    const mock = await mountPopup({ check_writing: () => CHECK });
    await translate();
    expect(mock.callsFor('check_writing')).toHaveLength(0);
    expect(el('writingOffer').hidden).toBe(false);

    el('btnEnableWriting').click();
    await flush();
    expect(mock.callsFor('set_check_writing')[0].args).toEqual({ enabled: true });
    expect(el('writingOffer').hidden).toBe(true);
    expect(el('writingCard').hidden).toBe(false);
  });

  it('does not ask again after a refusal', async () => {
    const mock = await mountPopup();
    await translate();
    el('btnDeclineWriting').click();
    await flush();
    await translate('again');
    expect(el('writingOffer').hidden).toBe(true);
    expect(mock.callsFor('check_writing')).toHaveLength(0);
  });

  it('saving other settings leaves the offer unanswered', async () => {
    const mock = await mountPopup();
    el('btnSaveSettings').click();
    await flush();
    expect(mock.callsFor('save_settings')[0].args.settings.checkWriting).toBe(null);
  });
});

import { assert, test } from 'orca/testing'
import { LANGS, MESSAGES, pickLang, translator } from './i18n'

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

test('every language has exactly the same keys, none empty', () => {
  const all = new Set(LANGS.flatMap((lang) => Object.keys(MESSAGES[lang])))
  for (const lang of LANGS) {
    const missing = [...all].filter((key) => !(key in MESSAGES[lang]))
    assert.deepEqual(missing, [], `${lang} is missing keys`)
    const empty = Object.entries(MESSAGES[lang]).filter(([, text]) => text.trim() === '').map(([key]) => key)
    assert.deepEqual(empty, [], `${lang} has empty strings`)
  }
})

test('every translation uses the same placeholders as English', () => {
  for (const lang of LANGS) {
    for (const [key, text] of Object.entries(MESSAGES.en)) {
      assert.deepEqual(placeholders(MESSAGES[lang][key] ?? ''), placeholders(text), `${lang}:${key}`)
    }
  }
})

test('picks Spanish only for Spanish locales, and the setting wins', () => {
  assert.equal(pickLang('auto', 'es-AR'), 'es')
  assert.equal(pickLang(undefined, 'es_419'), 'es')
  assert.equal(pickLang('auto', 'en-US'), 'en')
  assert.equal(pickLang('auto', 'fr'), 'en')
  assert.equal(pickLang('auto', null, undefined), 'en')
  assert.equal(pickLang('auto', null, 'es-ES'), 'es')
  // Locales come in priority order: the first one given decides, a later Spanish one does not.
  assert.equal(pickLang('auto', 'en-US', 'es-AR'), 'en')
  assert.equal(pickLang('auto', '', 'es-AR'), 'es')
  assert.equal(pickLang('en', 'es'), 'en')
  assert.equal(pickLang('es', 'en'), 'es')
})

test('fills placeholders and picks plural forms', () => {
  const en = translator('en')
  const es = translator('es')
  assert.equal(en('status.needs', { count: 1 }), '1 bot needs you')
  assert.equal(en('status.needs', { count: 3 }), '3 bots need you')
  assert.equal(es('status.needs', { count: 1 }), '1 bot te necesita')
  assert.equal(es('status.needs', { count: 2 }), '2 bots te necesitan')
  assert.equal(es('bots.needsYou', { count: 1 }), '1 te necesita')
  assert.equal(es('bots.needsYou', { count: 2 }), '2 te necesitan')
})

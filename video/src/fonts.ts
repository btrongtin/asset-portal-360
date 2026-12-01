import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import { continueRender, delayRender } from 'remotion'
import { FONTS } from './theme.ts'

// Hold every frame until the faces are in, or the first frames render in a fallback font.
const handle = delayRender('Loading Geist')
Promise.all([
  document.fonts.load(`600 64px ${FONTS.body}`),
  document.fonts.load(`400 28px ${FONTS.body}`),
  document.fonts.load(`600 88px ${FONTS.figure}`),
]).then(() => continueRender(handle))

import { Config } from '@remotion/cli/config'

// Frames are screenshots of a UI: JPEG at high quality keeps text crisp and renders faster than PNG.
Config.setVideoImageFormat('jpeg')
Config.setJpegQuality(95)

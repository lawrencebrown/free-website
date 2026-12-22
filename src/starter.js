// The content a new site starts with, until the owner goes through the first-time setup (public/admin/setup.js).
// Previews of a pull request show it too.
import { build, FIRST } from '../public/admin/setup.js';

export const starter = () => build(FIRST);

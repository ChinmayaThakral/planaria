// Which system this runs on. The finished package is made on one computer and runs on all the others. When the build tool
// sees process.platform or process.arch in a condition, it puts in the answer for the computer that builds, and the other
// half of the code is gone. Asked in this way, it has to leave the question open. `npm run check` looks for other ways.
const ask = (what) => Reflect.get(process, what);

export const PLATFORM = ask('platform');
export const WINDOWS = PLATFORM === 'win32';
export const MAC = PLATFORM === 'darwin';
export const ARM = ask('arch') === 'arm64';

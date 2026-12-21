import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// The input is the repository's known 16-bar synthetic fixture, not arbitrary MusicXML.
export function longFixture(source, length = 208) {
  const bars = source.match(/<measure\b[^>]*>[\s\S]*?<\/measure>/g);
  const long = Array.from({length}, (_, i) => bars[i % bars.length]
    .replace(/<measure number="\d+"/, '<measure number="' + (i + 1) + '"')
    .replace(/ id="m(\d+)-n(\d+)"/g, (_, a, b) => ' id="m' + (i + 1) + '-n' + b + '"'));
  return source.replace(/<measure\b[\s\S]*<\/measure>/, long.join('\n'));
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const fixture=new URL('../../../fixtures/night-road-01/answer.musicxml',import.meta.url);
  process.stdout.write(longFixture(await readFile(fixture,'utf8')));
}

/** Tests for reading Wikimedia Commons answers (commons.ts). */
import { describe, expect, it } from 'vitest';
import {
  creditLine,
  fileTitle,
  fileUrl,
  licenseId,
  plainText,
  readCandidates,
  searchUrl,
  type Candidate,
  type QueryAnswer,
} from './commons.ts';

/** One file as the API describes it. */
function page(title: string, index: number, metadata: Record<string, string>) {
  const extmetadata = Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [key, { value }]),
  );

  return {
    title,
    index,
    imageinfo: [
      {
        url: `https://upload.example/${title}`,
        thumburl: `https://thumb.example/${title}`,
        width: 3000,
        height: 2000,
        descriptionurl: `https://commons.wikimedia.org/wiki/${title}`,
        extmetadata,
      },
    ],
  };
}

describe('licenseId', () => {
  it('accepts public domain, CC0, CC BY and CC BY-SA', () => {
    expect(licenseId('pd')).toBe('Public domain');
    expect(licenseId('cc0')).toBe('CC0-1.0');
    expect(licenseId('cc-by-2.0')).toBe('CC-BY-2.0');
    expect(licenseId('CC-BY-SA-4.0')).toBe('CC-BY-SA-4.0');
  });

  it('refuses non-commercial, no-derivatives and anything else', () => {
    expect(licenseId('cc-by-nc-2.0')).toBeUndefined();
    expect(licenseId('cc-by-nd-4.0')).toBeUndefined();
    expect(licenseId('gfdl')).toBeUndefined();
    expect(licenseId('')).toBeUndefined();
  });
});

describe('plainText', () => {
  it('drops tags, decodes entities and collapses spaces', () => {
    expect(plainText('<a href="x">Joe&nbsp;Elliott</a>\n &amp; <i>HAER</i> &#39;95&#x21;')).toBe(
      "Joe Elliott & HAER '95!",
    );
  });
});

describe('creditLine', () => {
  const base: Candidate = {
    title: 'File:X.jpg',
    pageUrl: '',
    scaledUrl: '',
    width: 1,
    height: 1,
    license: 'CC0-1.0',
    artist: '',
    credit: '',
    description: '',
    restrictions: [],
  };

  it('names the author', () => {
    expect(creditLine({ ...base, artist: 'Scott A. Miller', credit: 'Own work' })).toBe(
      'Scott A. Miller, via Wikimedia Commons',
    );
  });

  it('uses a short source when there is no author, never a long list of links', () => {
    expect(creditLine({ ...base, credit: 'Library of Congress' })).toBe(
      'Library of Congress, via Wikimedia Commons',
    );
    expect(creditLine({ ...base, credit: 'x'.repeat(81) })).toBe('Wikimedia Commons');
    expect(creditLine({ ...base, credit: 'Own work' })).toBe('Wikimedia Commons');
  });
});

describe('readCandidates', () => {
  const answer: QueryAnswer = {
    query: {
      pages: {
        '3': page('File:Second.jpg', 2, {
          License: 'cc-by-sa-3.0',
          LicenseShortName: 'CC BY-SA 3.0',
          Artist: '<span>Ann</span>',
          ImageDescription: 'A long <b>description</b> '.repeat(20),
          Restrictions: 'personality|trademarked',
        }),
        '1': page('File:First.jpg', 1, { License: 'pd', LicenseShortName: 'Public domain' }),
        '2': page('File:NC.jpg', 3, { License: 'cc-by-nc-2.0', LicenseShortName: 'CC BY-NC 2.0' }),
        '4': page('File:Fair.jpg', 4, { License: 'pd', NonFree: 'true' }),
        '-1': { title: 'File:Gone.jpg', missing: '' },
      },
    },
  };
  const { usable, rejected } = readCandidates(answer);

  it('keeps usable files in search order', () => {
    expect(usable.map((candidate) => candidate.title)).toEqual([
      'File:First.jpg',
      'File:Second.jpg',
    ]);
  });

  it('reads the license, author, restrictions and a short description', () => {
    const second = usable[1];

    expect(second?.license).toBe('CC-BY-SA-3.0');
    expect(second?.artist).toBe('Ann');
    expect(second?.restrictions).toEqual(['personality', 'trademarked']);
    expect(second?.description.length).toBeLessThanOrEqual(161);
    expect(second?.description.endsWith('…')).toBe(true);
    expect(second?.pageUrl).toBe('https://commons.wikimedia.org/wiki/File:Second.jpg');
  });

  it('says why the others are left out', () => {
    expect(rejected).toEqual([
      { title: 'File:Gone.jpg', reason: 'no such file' },
      { title: 'File:NC.jpg', reason: 'CC BY-NC 2.0 is not a free license we accept' },
      { title: 'File:Fair.jpg', reason: 'no license is not a free license we accept' },
    ]);
  });
});

describe('fileTitle', () => {
  it('reads a title, a bare name or a Commons address', () => {
    expect(fileTitle('File:A b.jpg')).toBe('File:A b.jpg');
    expect(fileTitle('file:A_b.jpg')).toBe('File:A b.jpg');
    expect(fileTitle('A b.jpg')).toBe('File:A b.jpg');
    expect(fileTitle('https://commons.wikimedia.org/wiki/File:A_%26_b.jpg?uselang=en')).toBe(
      'File:A & b.jpg',
    );
  });
});

describe('API addresses', () => {
  it('searches files only, asking for licenses and previews', () => {
    const params = new URL(searchUrl('https://api.example', 'Storm Lake', 6, 320)).searchParams;

    expect(params.get('gsrsearch')).toBe('Storm Lake filetype:bitmap');
    expect(params.get('gsrnamespace')).toBe('6');
    expect(params.get('gsrlimit')).toBe('6');
    expect(params.get('iiprop')).toBe('url|size|extmetadata');
    expect(params.get('iiurlwidth')).toBe('320');
  });

  it('asks for one file scaled to fit a square', () => {
    const params = new URL(fileUrl('https://api.example', 'X.jpg', 1600)).searchParams;

    expect(params.get('titles')).toBe('File:X.jpg');
    expect(params.get('iiurlwidth')).toBe('1600');
    expect(params.get('iiurlheight')).toBe('1600');
  });
});

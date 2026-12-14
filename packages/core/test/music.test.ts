import { describe, expect, it } from 'vitest';
import { fileExtension, isAudioFile, isDownloadLink, nextIndex, previousIndex, songFromFileName, songTime } from '../src';

describe('music helpers', () => {
  it('reads file endings from names and links', () => {
    expect(fileExtension('Song.MP3')).toBe('mp3');
    expect(fileExtension('https://example.com/a/b/track.m4a?x=1#t')).toBe('m4a');
    expect(fileExtension('https://example.com/watch')).toBe('');
    expect(fileExtension('.hidden')).toBe('');
  });

  it('accepts audio and refuses web pages and pictures', () => {
    expect(isAudioFile('x', 'audio/mpeg')).toBe(true);
    expect(isAudioFile('song.mp3', 'application/octet-stream')).toBe(true);
    expect(isAudioFile('song.mp3', 'text/html; charset=utf-8')).toBe(false);
    expect(isAudioFile('watch', 'text/html')).toBe(false);
    expect(isAudioFile('cover.jpg', 'image/jpeg')).toBe(false);
    expect(isAudioFile('notes.txt', null)).toBe(false);
    expect(isAudioFile('track.flac')).toBe(true);
  });

  it('allows only http and https links', () => {
    expect(isDownloadLink(' https://example.com/song.mp3 ')).toBe(true);
    expect(isDownloadLink('http://example.com/a.ogg')).toBe(true);
    expect(isDownloadLink('file:///sdcard/a.mp3')).toBe(false);
    expect(isDownloadLink('not a link')).toBe(false);
  });

  it('names songs from file names', () => {
    expect(songFromFileName('03 - Artist Name - My_Song.mp3')).toEqual({ artist: 'Artist Name', title: 'My Song' });
    expect(songFromFileName('https://x.org/music/Calm%20Morning.ogg?dl=1')).toEqual({ title: 'Calm Morning', artist: '' });
    expect(songFromFileName('.mp3')).toEqual({ title: '.mp3', artist: '' });
    expect(songFromFileName('')).toEqual({ title: 'Untitled song', artist: '' });
  });

  it('writes song times and moves around the list', () => {
    expect(songTime(0)).toBe('0:00');
    expect(songTime(65.9)).toBe('1:05');
    expect(songTime(3725)).toBe('1:02:05');
    expect(songTime(null)).toBe('0:00');
    expect(nextIndex(2, 3)).toBe(0);
    expect(previousIndex(0, 3)).toBe(2);
    expect(nextIndex(0, 0)).toBe(-1);
  });
});

/** Hands a text file to the player: the share sheet on a phone that can, else a download. */
export async function saveFile(
  name: string,
  type: string,
  text: string,
): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = new File([text], name, { type });
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Sharing was refused: save the file instead.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}

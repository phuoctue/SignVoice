const entryDocuments = ['/app', '/app/tu-dien', '/app/tu-dien/kham-pha', '/dang-nhap'];

export async function warmNextDocuments(target: URL): Promise<void> {
  const signal = AbortSignal.timeout(5000);
  for (const path of entryDocuments) {
    try {
      const response = await fetch(new URL(path, target), { redirect: 'error', signal });
      if (!response.ok) {
        await response.body?.cancel();
        console.warn(`Next.js document warm-up stopped at ${path} (HTTP ${response.status}).`);
        return;
      }
      await response.body?.pipeTo(new WritableStream());
    } catch {
      console.warn(`Next.js document warm-up stopped at ${path}.`);
      return;
    }
  }
}

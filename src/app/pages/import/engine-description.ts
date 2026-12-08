export function engineDescription(description: string | null, language: string): string {
  const text = description?.replace(/\r\n?/g, '\n').trim() ?? '';
  const sections = [...text.matchAll(/^(CS|EN)[ \t]*\n([\s\S]*?)(?=^(?:CS|EN)[ \t]*\n|(?![\s\S]))/gm)];
  if (sections.length === 0) {
    return text;
  }
  const locale = language.split('-')[0].toUpperCase();
  const section = sections.find((part) => part[1] === locale) ?? sections[0];
  return section[2].trim();
}

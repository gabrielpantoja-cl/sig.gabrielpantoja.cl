import Link from 'next/link';

const CAPITULOS = [
  { href: '/ecoinformatica/mapocho', texto: 'La nieve' },
  { href: '/ecoinformatica/mapocho/humedal', texto: 'El corredor verde' },
] as const;

/** Navegación entre los capítulos de «Mapocho, de la nieve al valle». */
export default function Capitulos({ actual }: { actual: (typeof CAPITULOS)[number]['href'] }) {
  return (
    <nav aria-label="Capítulos: Mapocho, de la nieve al valle" className="mb-5">
      <ul className="flex flex-wrap gap-2 text-sm">
        {CAPITULOS.map(({ href, texto }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={href === actual ? 'page' : undefined}
              className="block rounded-full border border-border px-3 py-1.5 hover:bg-accent aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
            >
              {texto}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

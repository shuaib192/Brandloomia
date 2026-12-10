import { Container } from "@/components/ui";

const brands = [
  "Ada's Bakery",
  "Northwind Studio",
  "Lumen Coffee",
  "Palm & Co.",
  "Kite Café",
  "Verdant",
  "Solstice",
  "Halcyon",
  "Marlow",
  "Bloom Events",
  "Ardent",
  "Cobalt",
];

export function LogoCloud() {
  return (
    <section className="relative border-y border-white/[0.06] py-10">
      <Container>
        <p className="mb-7 text-center text-xs font-medium uppercase tracking-[0.24em] text-faint">
          Powering independent businesses in 38 countries
        </p>
        <div className="relative overflow-hidden mask-fade-b [mask-image:linear-gradient(to_right,transparent,#000_12%,#000_88%,transparent)]">
          <div className="flex w-max animate-marquee items-center gap-12 pr-12">
            {[...brands, ...brands].map((name, i) => (
              <span
                key={`${name}-${i}`}
                className="flex shrink-0 items-center gap-2.5 text-lg font-semibold tracking-tight text-white/45 transition-colors hover:text-white/80"
              >
                <span
                  className="h-2.5 w-2.5 rounded-[3px]"
                  style={{
                    background: [
                      "#d95a30",
                      "#e9993f",
                      "#8faa68",
                      "#e9b45a",
                      "#a9c07a",
                    ][i % 5],
                  }}
                />
                {name}
              </span>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}

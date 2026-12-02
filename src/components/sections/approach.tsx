import { approachStages } from "@/content/site";
import { Reveal } from "@/components/ui/reveal";

export function Approach() {
  return (
    <section
      id="approach"
      className="section section--approach page-shell"
      aria-labelledby="approach-title"
    >
      <Reveal>
        <header className="approach-heading">
          <p className="eyebrow">Purpose before production</p>
          <h2 id="approach-title" className="display-heading text-balance">
            More than beautiful content.
          </h2>
          <p className="section-intro">
            Great visuals capture attention. Great strategy gives that attention direction.
          </p>
        </header>
      </Reveal>

      <Reveal delay={0.05}>
        <ol className="approach-list">
          {approachStages.map((stage, index) => (
            <li key={stage.title} className="approach-step">
              <span className="approach-number" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3>{stage.title}</h3>
              <p>{stage.description}</p>
            </li>
          ))}
        </ol>

        <p className="approach-signoff">Creative with purpose.</p>
      </Reveal>
    </section>
  );
}

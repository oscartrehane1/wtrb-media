import { Reveal } from "@/components/ui/reveal";

export function About() {
  return (
    <section
      id="about"
      className="section section--about page-shell"
      aria-labelledby="about-title"
    >
      <Reveal className="about-editorial">
        <header className="about-editorial-heading">
          <p className="eyebrow">About WtRB</p>
          <h2 id="about-title" className="display-heading text-balance">
            At home where the road bends.
          </h2>
        </header>

        <div className="about-editorial-copy">
          <p>
            WtRB Media is an independent creative production and content marketing studio specialising in travel, outdoor adventure and experience-led brands.
          </p>
          <p>
            Our approach is personal and collaborative, connecting commercial objectives with creative strategy, cinematic production and useful campaign assets.
          </p>
        </div>

        <p className="about-editorial-location">
          Based in the South of England. Available across the UK and internationally.
        </p>
      </Reveal>
    </section>
  );
}

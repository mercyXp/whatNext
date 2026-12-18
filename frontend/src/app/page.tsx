"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { BrandLogo } from "@/components/ui/brand-logo";

const categories = [
  { number: "01", title: "Careers", text: "Find professional paths that fit how you think, learn, and work.", color: "lavender", icon: "↗", image: "/Careers.jpg", alt: "A young professional considering career possibilities" },
  { number: "02", title: "Education & learning", text: "Explore courses, qualifications, skills, and subjects worth pursuing.", color: "cream", icon: "A+", image: "/Education.jpg", alt: "A young adult thoughtfully learning" },
  { number: "03", title: "Entrepreneurship", text: "Turn a problem, interest, or idea into a business worth testing.", color: "purple", icon: "◎", image: "/Entrepreneurship.jpg", alt: "An entrepreneur considering a new business" },
  { number: "04", title: "Freelancing & side hustles", text: "Build independent income and useful skills one experiment at a time.", color: "white", icon: "✦", image: "/Freelancing.jpg", alt: "An independent freelancer working on their own direction" },
  { number: "05", title: "Reinvention", text: "Explore a new direction without assuming you must begin from zero.", color: "soft", icon: "→", image: "/Reinvention.jpg", alt: "A person embracing a new chapter" },
];

const scenarios = [
  { text: "You’re finishing school, but have no idea what direction to take.", icon: "graduation", tone: "lime" },
  { text: "You have a job, but wonder whether it is where you want to be.", icon: "briefcase", tone: "cream" },
  { text: "You have a business idea, but do not know whether to pursue it.", icon: "idea", tone: "peach" },
  { text: "You feel ready for something different, yet cannot name what it is.", icon: "growth", tone: "sage" },
  { text: "You have experience, and are considering your next chapter.", icon: "rocket", tone: "lime" },
];

const scenarioIcons = [
  "/icons/Grad_cap.jpg",
  "/icons/briefcase.jpg",
  "/icons/lightBulb.jpg",
  "/icons/rocket.jpg",
  "/icons/Door.png",
] as const;

const journeyStages = [
  { number: "01", title: "Discover", description: "Understand yourself more deeply: your interests, strengths, values, motivations and where you are right now." },
  { number: "02", title: "Explore", description: "Discover possibilities across careers, education, entrepreneurship, freelancing and new directions." },
  { number: "03", title: "Evaluate", description: "Compare your options, examine the trade-offs and challenge assumptions before committing." },
  { number: "04", title: "Decide", description: "Find a direction that makes sense for your ambitions, circumstances and the life you want to build." },
  { number: "05", title: "Act", description: "Turn your direction into practical next steps, achievable goals and a plan you can start working on." },
];

const opportunities = [
  { title: "UX/UI Design", category: "Career", match: "Creative problem-solving", fit: "Strong fit", accent: "#7250B5" },
  { title: "Digital Marketing", category: "Independent income", match: "Communication and ideas", fit: "Worth exploring", accent: "#E9DFF7" },
  { title: "Social Enterprise", category: "Entrepreneurship", match: "Purpose and practical impact", fit: "Worth exploring", accent: "#292333" },
];

const philosophyMoments = [
  { heading: "Success is personal.", description: "There is no universal definition of success." },
  { heading: "Your circumstances aren't your future.", description: "Your current circumstances do not define your future." },
  { heading: "Difficulty isn't always a sign to quit.", description: "A difficult path is not automatically the wrong path." },
  { heading: "Reinvention isn't starting over.", description: "Changing direction does not mean starting from zero." },
  { heading: "You can explore without abandoning everything.", description: "Exploring possibilities does not require abandoning what you already have." },
  { heading: "Your decisions remain yours.", description: "You should remain in control of your decisions." },
];

function getActiveScenarioStep(list: HTMLDivElement | null, cards: Array<HTMLButtonElement | null>, viewportHeight: number) {
  if (!list) return 1;

  const listRect = list.getBoundingClientRect();
  if (!listRect.height) return 1;

  const readingLine = viewportHeight * 0.45;
  let nextIndex = 0;

  if (readingLine >= listRect.bottom) {
    nextIndex = scenarios.length - 1;
  } else if (readingLine > listRect.top) {
    let closestDistance = Number.POSITIVE_INFINITY;
    cards.forEach((card, index) => {
      if (!card) return;
      const cardRect = card.getBoundingClientRect();
      const distance = Math.abs(cardRect.top + cardRect.height / 2 - readingLine);
      if (distance < closestDistance) {
        closestDistance = distance;
        nextIndex = index;
      }
    });
  }

  return nextIndex + 1;
}

function Arrow({ className = "" }: { className?: string }) {
  return (
    <svg className={className} width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M3 9h11M10 4l5 5-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function HowItWorksJourney() {
  const [activeStage, setActiveStage] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const resumeTimerRef = useRef<number | null>(null);
  const stageButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function clearResumeTimer() {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }

  function pauseAtStage(index?: number) {
    clearResumeTimer();
    setIsPaused(true);
    if (index !== undefined) setActiveStage(index);
  }

  function resumeAfterDelay(delay = 3500) {
    clearResumeTimer();
    resumeTimerRef.current = window.setTimeout(() => {
      setIsPaused(false);
      resumeTimerRef.current = null;
    }, delay);
  }

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setTimeout(() => {
      setActiveStage((current) => (current + 1) % journeyStages.length);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [activeStage, isPaused]);

  useEffect(() => () => {
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
  }, []);

  function handleStageKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % journeyStages.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + journeyStages.length) % journeyStages.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = journeyStages.length - 1;
    }
    if (nextIndex !== undefined) {
      event.preventDefault();
      stageButtonRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <section id="how" className="how-journey-section px-5 py-20 sm:py-24 lg:py-32">
      <div className="mx-auto max-w-[1240px] lg:px-8">
        <div className="text-center">
          <p className="journey-eyebrow">How it works</p>
          <h2 className="display journey-heading">
            One journey. <span>Five steps.</span>
          </h2>
        </div>

        <div
          className="journey-orbit"
          role="group"
          aria-label="Explore the five stages of your discovery journey"
          onPointerEnter={() => pauseAtStage()}
          onPointerLeave={() => resumeAfterDelay()}
        >
          <svg className="journey-orbit-svg journey-orbit-desktop" viewBox="0 0 1000 380" preserveAspectRatio="none" aria-hidden="true">
            <ellipse cx="500" cy="190" rx="385" ry="118" className="journey-orbit-track" />
            <circle r="6" className="journey-orbit-traveler">
              <animateMotion
                dur="28s"
                repeatCount="indefinite"
                path="M 885 190 A 385 118 0 1 1 115 190 A 385 118 0 1 1 885 190"
              />
            </circle>
          </svg>
          <svg className="journey-orbit-svg journey-orbit-mobile" viewBox="0 0 360 560" preserveAspectRatio="none" aria-hidden="true">
            <ellipse cx="180" cy="280" rx="100" ry="228" className="journey-orbit-track" />
            <circle r="5" className="journey-orbit-traveler">
              <animateMotion
                dur="28s"
                repeatCount="indefinite"
                path="M 180 52 A 100 228 0 1 1 180 508 A 100 228 0 1 1 180 52"
              />
            </circle>
          </svg>

          {journeyStages.map((stage, index) => (
            <button
              key={stage.number}
              ref={(element) => { stageButtonRefs.current[index] = element; }}
              type="button"
              className={`journey-node ${activeStage === index ? "journey-node-active" : ""} journey-node-${index + 1}`}
              aria-label={`${stage.number} ${stage.title}. ${stage.description}`}
              aria-pressed={activeStage === index}
              onPointerEnter={() => pauseAtStage(index)}
              onFocus={() => pauseAtStage(index)}
              onBlur={() => resumeAfterDelay()}
              onClick={() => {
                pauseAtStage(index);
                resumeAfterDelay(6500);
              }}
              onKeyDown={(event) => handleStageKeyDown(event, index)}
            >
              <span className="journey-node-number">{stage.number}</span>
              <span className="journey-node-label">{stage.title}</span>
            </button>
          ))}
        </div>

        <div className="journey-description-frame" aria-live="polite" aria-atomic="true">
          <div key={journeyStages[activeStage].number} className="journey-description">
            <span className="journey-description-number">{journeyStages[activeStage].number}</span>
            <p>{journeyStages[activeStage].description}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function PhilosophyStory() {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const momentRefs = useRef<Array<HTMLElement | null>>([]);
  const [progress, setProgress] = useState(0);
  const [travelDistance, setTravelDistance] = useState(0);
  const activeIndex = Math.min(philosophyMoments.length - 1, Math.round(progress * (philosophyMoments.length - 1)));

  useEffect(() => {
    const section = sectionRef.current;
    const track = trackRef.current;
    if (!section || !track) return;

    const horizontalMode = window.matchMedia("(min-width: 768px) and (prefers-reduced-motion: no-preference)");
    let scrollDistance = 0;
    let frame = 0;

    const updateProgress = () => {
      frame = 0;
      if (horizontalMode.matches) {
        const sectionTop = section.getBoundingClientRect().top;
        const nextProgress = Math.max(0, Math.min(1, (76 - sectionTop) / Math.max(1, scrollDistance)));
        setProgress((current) => Math.abs(current - nextProgress) < 0.001 ? current : nextProgress);
        return;
      }

      const readingLine = window.innerHeight * 0.45;
      let closestDistance = Number.POSITIVE_INFINITY;
      let currentIndex = 0;
      momentRefs.current.forEach((moment, index) => {
        if (!moment) return;
        const rect = moment.getBoundingClientRect();
        const distance = Math.abs(rect.top + rect.height / 2 - readingLine);
        if (distance < closestDistance) {
          closestDistance = distance;
          currentIndex = index;
        }
      });
      setProgress(currentIndex / (philosophyMoments.length - 1));
    };

    const scheduleProgressUpdate = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(updateProgress);
    };

    const measure = () => {
      if (horizontalMode.matches) {
        const nextTravelDistance = Math.max(0, track.scrollWidth - window.innerWidth);
        scrollDistance = Math.max(nextTravelDistance, window.innerHeight * philosophyMoments.length);
        section.style.setProperty("--philosophy-scroll-distance", `${scrollDistance}px`);
        setTravelDistance((current) => current === nextTravelDistance ? current : nextTravelDistance);
      } else {
        scrollDistance = 0;
        section.style.removeProperty("--philosophy-scroll-distance");
        setTravelDistance(0);
      }
      scheduleProgressUpdate();
    };

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(track);
    window.addEventListener("scroll", scheduleProgressUpdate, { passive: true });
    window.addEventListener("resize", measure);
    horizontalMode.addEventListener("change", measure);
    measure();

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener("scroll", scheduleProgressUpdate);
      window.removeEventListener("resize", measure);
      horizontalMode.removeEventListener("change", measure);
      section.style.removeProperty("--philosophy-scroll-distance");
    };
  }, []);

  return (
    <section
      id="philosophy"
      ref={sectionRef}
      className="philosophy-story"
      aria-labelledby="philosophy-heading"
    >
      <div className="philosophy-sticky">
        <div className="philosophy-atmosphere" aria-hidden="true" />
        <header className="philosophy-header">
          <div className="philosophy-intro">
            <p className="philosophy-eyebrow">Our philosophy</p>
            <h2 id="philosophy-heading">Your path doesn’t have to look like anyone else’s.</h2>
          </div>
          <div className="philosophy-progress">
            <span className="philosophy-progress-count" aria-live="polite">
              {String(activeIndex + 1).padStart(2, "0")} <span>/ 06</span>
            </span>
            <div
              className="philosophy-progress-track"
              role="progressbar"
              aria-label="Philosophy story progress"
              aria-valuemin={1}
              aria-valuemax={philosophyMoments.length}
              aria-valuenow={activeIndex + 1}
            >
              <span style={{ transform: `scaleX(${progress})` }} />
            </div>
          </div>
        </header>

        <div className="philosophy-character">
          <span className="philosophy-character-glow" aria-hidden="true" />
          <Image
            src="/sections/ourPhilosophy.png"
            alt="A thoughtful young Black man wearing a purple jacket and cream trousers"
            fill
            sizes="(max-width: 767px) 160px, (max-width: 1023px) 280px, 420px"
            className="philosophy-character-image"
          />
        </div>

        <div className="philosophy-track-window">
          <div
            ref={trackRef}
            className="philosophy-track"
            style={{ transform: `translate3d(-${travelDistance * progress}px, 0, 0)` }}
          >
            {philosophyMoments.map((moment, index) => (
              <article
                key={moment.heading}
                ref={(element) => { momentRefs.current[index] = element; }}
                className={`philosophy-moment ${activeIndex === index ? "philosophy-moment-active" : ""}`}
                aria-current={activeIndex === index ? "step" : undefined}
              >
                <div className="philosophy-moment-meta">
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <i aria-hidden="true" />
                </div>
                <h3>{moment.heading}</h3>
                <p>{moment.description}</p>
              </article>
            ))}
          </div>
        </div>

        <p className="philosophy-scroll-hint" aria-hidden="true">
          Scroll to explore <span>↓</span>
        </p>
      </div>
    </section>
  );
}

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [demoChoice, setDemoChoice] = useState<"creative" | "accounting" | null>(null);
  const [sceneOffset, setSceneOffset] = useState({ x: 0, y: 0 });
  const [activeStep, setActiveStep] = useState(1);
  const [timelineDotPositions, setTimelineDotPositions] = useState<number[]>([]);
  const scenarioListRef = useRef<HTMLDivElement>(null);
  const scenarioCardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hoveredCardStepRef = useRef<number | null>(null);

  useEffect(() => {
    const section = document.querySelector("[data-human-question]");
    if (!section) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) section.classList.add("human-question-visible");
      },
      { threshold: 0.18 }
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const list = scenarioListRef.current;
    if (!list) return;

    const updateDotPositions = () => {
      const listRect = list.getBoundingClientRect();
      if (!listRect.height) return;

      const positions = scenarioCardRefs.current
        .slice(0, scenarios.length)
        .map((card, index) => {
          if (!card) return ((index + 0.5) / scenarios.length) * 100;
          const cardRect = card.getBoundingClientRect();
          return ((cardRect.top + cardRect.height / 2 - listRect.top) / listRect.height) * 100;
        });
      setTimelineDotPositions(positions);
    };

    updateDotPositions();
    const resizeObserver = new ResizeObserver(updateDotPositions);
    resizeObserver.observe(list);
    scenarioCardRefs.current.forEach((card) => {
      if (card) resizeObserver.observe(card);
    });
    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    const list = scenarioListRef.current;
    if (!list) return;

    let frame = 0;
    const updateActiveCard = () => {
      frame = 0;
      if (hoveredCardStepRef.current !== null) return;
      const nextStep = getActiveScenarioStep(list, scenarioCardRefs.current, window.innerHeight);
      setActiveStep((current) => current === nextStep ? current : nextStep);
    };
    const handleScroll = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(updateActiveCard);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  const activateCardStep = (step: number) => setActiveStep(step);
  const activateHoveredCardStep = (step: number) => {
    hoveredCardStepRef.current = step;
    setActiveStep(step);
  };
  const restoreScrollStep = (step: number, card: HTMLButtonElement) => {
    if (card.matches(":hover")) return;
    if (hoveredCardStepRef.current === step) hoveredCardStepRef.current = null;
    setActiveStep(getActiveScenarioStep(scenarioListRef.current, scenarioCardRefs.current, window.innerHeight));
  };

  const fallbackDotPositions = scenarios.map((_, index) => ((index + 0.5) / scenarios.length) * 100);
  const dotPositions = fallbackDotPositions.map((position, index) => timelineDotPositions[index] ?? position);
  const progressStart = dotPositions[0] ?? 10;
  const progressEnd = dotPositions[dotPositions.length - 1] ?? 90;
  const progressRange = Math.max(1, progressEnd - progressStart);
  const activeIndex = activeStep - 1;
  const progressHeight = Math.max(0, Math.min(100, ((dotPositions[activeIndex] ?? progressStart) - progressStart) / progressRange * 100));

  return (
    <main className="overflow-x-clip bg-[#F7F3EC] text-[#292333]">
      <header className="fixed inset-x-0 top-0 z-50 border-b border-transparent bg-[#F7F3EC]/95 backdrop-blur-md">
        <nav className="mx-auto flex h-[76px] max-w-[1240px] items-center justify-between px-5 lg:px-8" aria-label="Primary navigation">
          <BrandLogo header />
          <div className="hidden items-center gap-8 text-sm font-bold md:flex">
            <a className="nav-link" href="#how">How it works</a>
            <a className="nav-link" href="#possibilities">Explore possibilities</a>
            <a className="nav-link" href="#philosophy">About</a>
            <Link className="nav-link" href="/dashboard">Workspace</Link>
          </div>
          <Link href="/discover" className="hidden rounded-full bg-[#7250B5] px-5 py-3 text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(114,80,181,.18)] transition hover:-translate-y-0.5 hover:bg-[#292333] md:inline-flex">
            Start discovering
          </Link>
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            onClick={() => setMenuOpen((open) => !open)}
            className="grid h-11 w-11 place-items-center rounded-full border border-[#292333]/15 md:hidden"
          >
            <span className="text-xl leading-none">{menuOpen ? "×" : "≡"}</span>
          </button>
        </nav>
        {menuOpen && (
          <div id="mobile-navigation" className="border-t border-[#292333]/10 bg-[#F7F3EC] px-5 py-5 md:hidden">
            <div className="flex flex-col gap-5 text-base font-bold">
              <a href="#how" onClick={() => setMenuOpen(false)}>How it works</a>
              <a href="#possibilities" onClick={() => setMenuOpen(false)}>Explore possibilities</a>
              <a href="#pillars" onClick={() => setMenuOpen(false)}>Three questions</a>
              <a href="#philosophy" onClick={() => setMenuOpen(false)}>About</a>
              <Link href="/dashboard" onClick={() => setMenuOpen(false)}>Workspace</Link>
              <Link href="/discover" className="mt-1 rounded-full bg-[#7250B5] px-5 py-3.5 text-center text-white">Start discovering</Link>
            </div>
          </div>
        )}
      </header>

      <section className="relative min-h-[760px] px-5 pt-[76px] lg:min-h-[820px]">
        <div className="mx-auto grid max-w-[1240px] items-center gap-12 py-16 lg:grid-cols-[1.02fr_.98fr] lg:px-8 lg:py-24">
          <div className="relative z-10 max-w-[680px]">
            <p className="reveal mb-7 text-xs font-extrabold uppercase tracking-[0.2em] text-[#7250B5]">A place to think about what comes next</p>
            <h1 className="display reveal max-w-[620px] text-[48px] leading-[0.98] tracking-[-0.035em] sm:text-[64px] lg:text-[82px]">
              You don’t have to have your whole life figured out.
            </h1>
            <p className="mt-7 max-w-[540px] text-lg leading-8 text-[#625A68]">
              You just need to discover what could come next.
            </p>
            <p className="mt-4 max-w-[560px] leading-7 text-[#625A68]">
              Understand yourself, explore possibilities, and find a direction worth pursuing — with a thoughtful AI mentor by your side. Type, or speak and hear the reply.
            </p>
            <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <Link href="/discover" className="button-primary">
                Begin your discovery <Arrow />
              </Link>
              <a href="#how" className="button-secondary">See how it works</a>
            </div>
            <p className="mt-5 text-xs font-bold text-[#625A68]">Free to use · No account required to start</p>
          </div>

          <div className="relative mx-auto h-[430px] w-full max-w-[520px] lg:h-[560px]" aria-label="Illustration of multiple possible directions">
            <div className="absolute right-[4%] top-[4%] h-[82%] w-[82%] rounded-[48%_52%_58%_42%] bg-[#E9DFF7]" />
            <div className="absolute right-[13%] top-[12%] h-[68%] w-[66%] rotate-6 rounded-[32px] border border-[#7250B5]/15 bg-white/70 shadow-[0_30px_80px_rgba(73,51,109,.12)]" />
            <div className="hero-card hero-card-one">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#7250B5]">A path worth exploring</span>
              <p className="mt-4 max-w-[210px] text-[24px] font-extrabold leading-[1.12]">Use what you know to solve real problems.</p>
              <div className="mt-7 flex items-center gap-3 text-xs font-bold">
                <span className="h-1.5 w-24 overflow-hidden rounded-full bg-[#E9DFF7]"><span className="block h-full w-[68%] rounded-full bg-[#7250B5]" /></span>
                68% curious
              </div>
            </div>
            <div className="hero-card hero-card-two">
              <span className="text-xs font-bold">Next step</span>
              <p className="mt-2 text-[16px] font-extrabold">Talk it through</p>
            </div>
            <div className="absolute left-[2%] top-[15%] h-28 w-28 rounded-full border border-[#7250B5]/30" />
            <svg className="absolute bottom-[5%] left-[8%] h-32 w-52" viewBox="0 0 208 128" fill="none" aria-hidden="true">
              <path d="M7 115C51 112 46 58 91 63c34 4 31-31 69-47" stroke="#7250B5" strokeWidth="2" strokeDasharray="5 7" />
              <circle cx="160" cy="16" r="7" fill="#7250B5" />
            </svg>
          </div>
        </div>
      </section>

      <section id="pillars" className="px-5 pb-8 pt-4 lg:px-8">
        <div className="mx-auto grid max-w-[1240px] gap-4 md:grid-cols-3">
          {[
            ["01", "What is possible?", "Careers, study, entrepreneurship, and personal development you may not have named yet. They are possibilities to investigate, not promises."],
            ["02", "What makes sense for me?", "Compare entry effort, skills, time, money, and risk against the life you actually have. Staying where you are can still be the right answer."],
            ["03", "What comes next?", "Leave with a small pathway: a skill, a project, a source you can recheck, and a first step that fits this week."],
          ].map(([number, title, text]) => (
            <article key={number} className="rounded-[28px] border border-[#292333]/10 bg-white p-6">
              <p className="text-xs font-extrabold tracking-[0.16em] text-[#7250B5]">{number}</p>
              <h2 className="mt-4 text-2xl font-extrabold">{title}</h2>
              <p className="mt-3 text-sm leading-6 text-[#625A68]">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section
        data-human-question
        className="human-question px-5 py-20 lg:py-28"
        onMouseMove={(event) => {
          if (window.matchMedia("(pointer: fine)").matches) {
            const rect = event.currentTarget.getBoundingClientRect();
            setSceneOffset({
              x: ((event.clientX - rect.left) / rect.width - 0.5) * 10,
              y: ((event.clientY - rect.top) / rect.height - 0.5) * 8,
            });
          }
        }}
        onMouseLeave={() => setSceneOffset({ x: 0, y: 0 })}
      >
        <div className="mx-auto max-w-[1240px] lg:px-8">
          <div className="human-question-grid">
            <div className="human-question-left">
              <div className="human-heading">
                <p className="section-kicker">The human question</p>
                <h2 className="display mt-5 max-w-[520px] text-[44px] leading-[1.02] lg:text-[62px]">
                  Somewhere along the way, we start wondering:
                  <span className="human-emphasis">What next?</span>
                </h2>
              </div>

              <div className="human-illustration" style={{ transform: `translate3d(${sceneOffset.x * 0.35}px, ${sceneOffset.y * 0.35}px, 0)` }} aria-label="Illustration of a person considering different future paths">
                <Image
                  src="/human_decision.png"
                  alt="A young woman thoughtfully considering her next possibilities"
                  width={1199}
                  height={1312}
                  sizes="(max-width: 639px) 90vw, (max-width: 1023px) 42vw, 440px"
                  className="human-decision-image"
                />
              </div>
            </div>

            <div ref={scenarioListRef} className="situation-list" role="group" aria-label="Starting points for reflection">
              {scenarios.map((scenario, index) => (
                <button
                  type="button"
                  ref={(element) => { scenarioCardRefs.current[index] = element; }}
                  key={scenario.text}
                  className={`situation-card situation-${scenario.tone} ${activeStep === index + 1 ? "situation-active" : ""}`}
                  aria-current={activeStep === index + 1 ? "step" : undefined}
                  onPointerEnter={() => activateHoveredCardStep(index + 1)}
                  onPointerLeave={(event) => restoreScrollStep(index + 1, event.currentTarget)}
                  onFocus={() => activateCardStep(index + 1)}
                  onBlur={(event) => restoreScrollStep(index + 1, event.currentTarget)}
                  onClick={() => activateCardStep(index + 1)}
                  style={{ "--card-index": index } as CSSProperties}
                >
                  <span className="situation-number">{String(index + 1).padStart(2, "0")}</span>
                  <span className="situation-icon">
                    <Image
                      src={scenarioIcons[index]}
                      alt=""
                      width={46}
                      height={46}
                      className="human-question-icon-image"
                    />
                  </span>
                  <span className="situation-copy">{scenario.text}</span>
                  <span className="situation-arrow" aria-hidden="true">↗</span>
                </button>
              ))}
              <aside className="situation-timeline" role="group" aria-label="Reading progress through the five scenarios">
                <div
                  className="situation-timeline-track"
                  aria-hidden="true"
                  style={{ top: `${progressStart}%`, height: `${progressRange}%` }}
                >
                  <span className="situation-timeline-progress" style={{ height: `${progressHeight}%` }} />
                </div>
                <ol className="situation-timeline-dots">
                  {scenarios.map((_, index) => (
                    <li
                      key={index}
                      aria-current={activeStep === index + 1 ? "step" : undefined}
                      style={{ top: `${dotPositions[index]}%` }}
                    >
                      {String(index + 1).padStart(2, "0")}
                    </li>
                  ))}
                </ol>
              </aside>
            </div>
          </div>

          <div className="human-closing">
            <p className="display">
              Different starting points.
              <span>One shared question: <em>what next?</em></span>
            </p>
            <span className="human-underline" aria-hidden="true" />
          </div>
        </div>
      </section>

      <section id="possibilities" className="px-5 py-24 lg:py-32">
        <div className="mx-auto max-w-[1240px] lg:px-8">
          <div className="flex items-end justify-between gap-8">
            <div>
              <p className="section-kicker">More than one way forward</p>
              <h2 className="display mt-5 max-w-[720px] text-[44px] leading-[1.02] lg:text-[62px]">Your future doesn’t fit inside one category.</h2>
            </div>
          </div>
          <div className="mt-14 grid auto-rows-[270px] gap-4 md:grid-cols-2 lg:grid-cols-12">
            {categories.map((category, index) => (
              <article
                key={category.title}
                className={`category-card category-${category.color} ${index === 0 ? "lg:col-span-5" : ""} ${index === 1 ? "lg:col-span-3" : ""} ${index === 2 ? "lg:col-span-4" : ""} ${index === 3 ? "lg:col-span-7" : ""} ${index === 4 ? "lg:col-span-5" : ""}`}
              >
                <div className="flex items-start justify-between">
                  <span className="text-xs font-extrabold opacity-60">{category.number}</span>
                  <span className="grid h-12 w-12 place-items-center rounded-full border border-current/20 text-xl">{category.icon}</span>
                </div>
                <div className="category-image">
                  <Image
                    src={category.image}
                    alt={category.alt}
                    fill
                    sizes="(max-width: 639px) 120px, 132px"
                    className="object-cover"
                  />
                </div>
                <div className="category-copy">
                  <h3 className="text-[24px] font-extrabold tracking-tight">{category.title}</h3>
                  <p className="mt-3 max-w-[320px] leading-6 opacity-75">{category.text}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#292333] px-5 py-24 text-white lg:py-32">
        <div className="mx-auto grid max-w-[1240px] gap-14 lg:grid-cols-[.75fr_1.25fr] lg:px-8">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#E9DFF7]">Introducing the mentor</p>
            <h2 className="display mt-5 text-[44px] leading-[1.03] lg:text-[60px]">Not another quiz. A conversation that helps you think.</h2>
            <p className="mt-6 max-w-[440px] leading-7 text-[#E4DCF2]">
              It asks thoughtful questions, identifies patterns, challenges assumptions, and helps you examine possibilities you may not have considered.
            </p>
          </div>
          <div className="overflow-hidden rounded-[28px] border border-white/10 bg-[#F7F3EC] text-[#292333] shadow-[0_30px_80px_rgba(20,10,40,.24)]">
            <div className="flex items-center gap-2 border-b border-[#292333]/10 px-5 py-4">
              <span className="h-2.5 w-2.5 rounded-full bg-[#7250B5]" />
              <span className="ml-2 text-xs font-extrabold">What Next? Mentor</span>
              <span className="ml-auto text-[10px] font-bold uppercase tracking-widest text-[#625A68]">Example conversation</span>
            </div>
            <div className="min-h-[420px] space-y-5 px-5 py-7 sm:px-7">
              <div className="flex justify-end">
                <p className="chat-bubble user">I studied accounting, but I’m not sure I want to spend my life doing it.</p>
              </div>
              <div className="flex justify-start">
                <p className="chat-bubble mentor">That’s worth exploring. Is it accounting itself that doesn’t interest you, the environment you experienced, or the kind of work you’ve been exposed to?</p>
              </div>
              {demoChoice ? (
                <>
                  <div className="flex justify-end">
                    <p className="chat-bubble user">{demoChoice === "creative" ? "I think I want something more creative." : "I’m open to accounting paths too."}</p>
                  </div>
                  <div className="flex justify-start">
                    <p className="chat-bubble mentor">{demoChoice === "creative" ? "Let’s investigate that. Are you drawn to building things, communicating ideas, solving open-ended problems, or expressing yourself visually?" : "Good. Before changing direction, let’s identify which parts of accounting feel useful and which parts feel limiting."}</p>
                  </div>
                </>
              ) : (
                <div className="pt-2">
                  <p className="mb-3 text-xs font-bold text-[#625A68]">Choose a direction to continue the example:</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setDemoChoice("creative")} className="choice-button">Something more creative</button>
                    <button type="button" onClick={() => setDemoChoice("accounting")} className="choice-button">Explore accounting differently</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <HowItWorksJourney />

      <section className="px-5 py-24 lg:py-32">
        <div className="mx-auto grid max-w-[1240px] items-center gap-14 lg:grid-cols-[1.12fr_.88fr] lg:px-8">
          <div className="profile-preview">
            <div className="border-b border-[#292333]/10 px-6 py-5">
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#7250B5]">Your discovery profile</p>
              <p className="mt-2 text-sm text-[#625A68]">A working picture — review and correct anything.</p>
            </div>
            <div className="grid gap-4 p-6 sm:grid-cols-2">
              {[
                ["Interests", "Visual communication, community, solving problems"],
                ["Strengths", "Clear thinking, organisation, listening"],
                ["Working preferences", "Variety, collaborative work, creative thinking"],
                ["Constraints", "Limited spare time, prefers local learning options"],
              ].map(([title, value]) => (
                <div key={title} className="rounded-2xl border border-[#292333]/8 bg-white p-5">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#7250B5]">{title}</p>
                  <p className="mt-3 text-sm leading-6">{value}</p>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="section-kicker">Your discovery profile</p>
            <h2 className="display mt-5 text-[44px] leading-[1.04] lg:text-[58px]">Patterns, not fixed labels.</h2>
            <p className="mt-6 leading-8 text-[#625A68]">
              What Next turns a conversation into structured insights you can review. It distinguishes what you have shared from what the mentor has inferred.
            </p>
            <p className="mt-4 leading-7 text-[#625A68]">You remain free to correct, add, or remove anything before those insights shape your possibilities.</p>
          </div>
        </div>
      </section>

      <section className="bg-[#E9DFF7] px-5 py-24 lg:py-32">
        <div className="mx-auto max-w-[1240px] lg:px-8">
          <p className="section-kicker">Explore your possibilities</p>
          <h2 className="display mt-5 max-w-[760px] text-[44px] leading-[1.04] lg:text-[62px]">A few directions, thoughtfully considered.</h2>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {opportunities.map((item) => (
              <article key={item.title} className="opportunity-card">
                <div className="h-2 w-12 rounded-full" style={{ background: item.accent }} />
                <p className="mt-8 text-xs font-extrabold uppercase tracking-[0.14em] text-[#7250B5]">{item.category}</p>
                <h3 className="mt-3 text-[26px] font-extrabold">{item.title}</h3>
                <p className="mt-5 text-sm text-[#625A68]">{item.match}</p>
                <div className="mt-8 space-y-3 border-t border-[#292333]/10 pt-5 text-sm">
                  <p><span className="font-extrabold">Why explore:</span> {item.fit}</p>
                  <p><span className="font-extrabold">First experiment:</span> Try a small project or conversation.</p>
                </div>
              </article>
            ))}
          </div>
          <p className="mt-6 text-xs text-[#625A68]">Examples only. Possibilities are not guarantees or live job vacancies.</p>
        </div>
      </section>

      <section className="bg-white px-5 py-24 lg:py-32">
        <div className="mx-auto grid max-w-[1240px] items-end gap-12 lg:grid-cols-[.75fr_1.25fr] lg:px-8">
          <div>
            <p className="section-kicker">From possibility to action</p>
            <h2 className="display mt-5 text-[44px] leading-[1.04] lg:text-[58px]">An idea becomes powerful when you know what to do with it.</h2>
          </div>
          <div className="plan-preview">
            <div className="border-b border-[#292333]/10 px-6 py-5">
              <p className="text-xs font-bold uppercase tracking-widest text-[#7250B5]">Explore UX/UI design</p>
              <p className="mt-2 text-xl font-extrabold">A 30-day learning experiment</p>
            </div>
            <div className="grid sm:grid-cols-2">
              {[
                ["01", "First step", "Observe three apps and note friction points."],
                ["02", "Skill to build", "Complete one short interface design exercise."],
                ["03", "Resource", "Use a free local or online beginner programme."],
                ["04", "Milestone", "Create and share one small case study."],
              ].map(([number, title, text]) => (
                <div key={number} className="border-b border-r border-[#292333]/10 p-6 last:border-b-0">
                  <span className="text-xs font-extrabold text-[#7250B5]">{number}</span>
                  <h3 className="mt-3 font-extrabold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#625A68]">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <PhilosophyStory />

      <section className="px-5 py-20 lg:py-28">
        <div className="cta-panel mx-auto max-w-[1240px] px-6 py-16 text-center lg:px-16 lg:py-20">
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#625A68]">Your next chapter</p>
          <h2 className="display mx-auto mt-5 max-w-[820px] text-[48px] leading-[1.02] lg:text-[72px]">Your next chapter starts with a question.</h2>
          <p className="mx-auto mt-6 max-w-[620px] leading-7 text-[#625A68]">You don’t need all the answers today. Start with a conversation and discover what might be possible.</p>
          <Link href="/discover" className="button-primary mx-auto mt-8">
            Start discovering <Arrow />
          </Link>
          <p className="mt-5 text-xs font-bold text-[#625A68]">Free to use · No account required to begin</p>
        </div>
      </section>

      <footer className="bg-[#292333] px-5 py-14 text-white">
        <div className="mx-auto max-w-[1240px] lg:px-8">
          <div className="grid gap-10 md:grid-cols-[1fr_auto]">
            <div>
              <BrandLogo light />
              <p className="mt-5 max-w-[360px] leading-7 text-[#625A68]">A thoughtful space to understand yourself, explore possibilities, and find meaningful next steps.</p>
            </div>
            <div className="grid grid-cols-2 gap-x-12 gap-y-4 text-sm font-bold md:grid-cols-3">
              <a href="#how">How it works</a>
              <a href="#possibilities">Explore possibilities</a>
              <a href="#philosophy">About</a>
              <Link href="/privacy">Privacy policy</Link>
              <Link href="/terms">Terms of service</Link>
              <Link href="/discover">Begin discovery</Link>
            </div>
          </div>
          <p className="mt-14 border-t border-white/10 pt-6 text-sm text-[#625A68]">Wherever you are in life, there’s always a next chapter.</p>
        </div>
      </footer>
    </main>
  );
}

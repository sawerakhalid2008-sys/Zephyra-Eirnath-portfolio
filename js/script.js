(() => {
  "use strict";
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const body = document.body;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Atmospheric sparkle field. A fresh trail is emitted from the viewport edge
  // while scrolling; the ambient stars remain subtle and never block clicks.
  const canvas = document.createElement("canvas");
  canvas.className = "sparkle-canvas";
  canvas.setAttribute("aria-hidden", "true");
  body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, particles = [], lastScroll = scrollY, scrollBusy = false;
  const rand = (a, b) => Math.random() * (b - a) + a;
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  addEventListener("resize", resize, { passive: true });

  function addSparkle(x = rand(0, W), y = rand(0, H), boost = 1, vx, vy) {
    particles.push({
      x, y, r: rand(1.1, 2.8) * boost, age: 0, life: rand(42, 82),
      vx: vx ?? rand(-.28, .28), vy: vy ?? rand(-.55, -.12),
      phase: rand(0, Math.PI * 2), hue: rand(265, 295)
    });
    if (particles.length > 260) particles.splice(0, particles.length - 260);
  }
  for (let i = 0; i < 38; i++) addSparkle();
  function drawSparkles() {
    ctx.clearRect(0, 0, W, H);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age++; p.x += p.vx; p.y += p.vy; p.phase += .075;
      const fade = Math.sin(Math.min(1, p.age / p.life) * Math.PI);
      const alpha = fade * (.28 + .55 * (Math.sin(p.phase) ** 2));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `hsl(${p.hue} 90% 90%)`;
      ctx.shadowColor = "#d9aaff"; ctx.shadowBlur = 13;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase * .35);
      ctx.beginPath(); ctx.arc(0, 0, p.r * (.7 + .3 * Math.sin(p.phase)), 0, Math.PI * 2); ctx.fill();
      if (p.r > 1.7) {
        ctx.fillRect(-p.r * 2.5, -.45, p.r * 5, .9);
        ctx.fillRect(-.45, -p.r * 2.5, .9, p.r * 5);
      }
      ctx.restore();
      if (p.age >= p.life) particles.splice(i, 1);
    }
    requestAnimationFrame(drawSparkles);
  }
  if (!reduceMotion) drawSparkles();

  let scrollThrottle = 0;
  addEventListener("scroll", () => {
    if (reduceMotion) return;
    const now = scrollY, delta = Math.abs(now - lastScroll);
    if (delta > 2) {
      const count = Math.min(13, Math.max(3, Math.round(delta / 8)));
      const direction = now > lastScroll ? -1 : 1;
      for (let i = 0; i < count; i++) {
        const x = rand(12, W - 12);
        const y = direction < 0 ? rand(H * .72, H + 12) : rand(-12, H * .28);
        addSparkle(x, y, rand(1, 1.5), rand(-.45, .45), direction * rand(.35, 1.05));
      }
      lastScroll = now;
    }
    // Keep reveal effects in sync with scroll without creating a timer loop.
    scrollThrottle++;
  }, { passive: true });

  // One shared sound engine for every interactive tab, including the work filters.
  // A hover tries to resume audio immediately; the first click/tap also unlocks it
  // on browsers that do not allow audio from hover alone.
  let audioContext = null;
  let audioUnlocked = false;
  function getAudioContext() {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioContext) audioContext = new AudioCtor();
    return audioContext;
  }
  function unlockHoverAudio() {
    const audio = getAudioContext();
    if (!audio) return Promise.resolve(false);
    return audio.resume().then(() => {
      audioUnlocked = audio.state === "running";
      return audioUnlocked;
    }).catch(() => false);
  }
  function playTabHoverSound() {
    const audio = getAudioContext();
    if (!audio) return;
    const play = () => {
      if (audio.state !== "running") return;
      const now = audio.currentTime;
      // Soft, short glassy shimmer; low volume, clear attack, quick fade.
      [{ f: 740, t: 0, d: .22, v: .065 }, { f: 988, t: .045, d: .29, v: .045 }].forEach(n => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        const filter = audio.createBiquadFilter();
        osc.type = "sine";
        osc.frequency.setValueAtTime(n.f, now + n.t);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(2200, now + n.t);
        gain.gain.setValueAtTime(.0001, now + n.t);
        gain.gain.exponentialRampToValueAtTime(n.v, now + n.t + .018);
        gain.gain.exponentialRampToValueAtTime(.0001, now + n.t + n.d);
        osc.connect(filter); filter.connect(gain); gain.connect(audio.destination);
        osc.start(now + n.t); osc.stop(now + n.t + n.d + .02);
      });
    };
    if (audio.state === "running") play();
    else audio.resume().then(() => { audioUnlocked = audio.state === "running"; play(); }).catch(() => {});
  }
  document.addEventListener("pointerdown", () => { unlockHoverAudio(); }, { capture: true, passive: true });
  document.addEventListener("keydown", () => { unlockHoverAudio(); }, { capture: true });
  // Delegate the sound to every navigation/tab-style control, including CTAs
  // and controls added later by page scripts. This prevents individual tabs
  // from being missed because they use a different class name.
  const hoverSoundTargets = [
    ".site-header a", ".float-nav a", ".filters button", ".pill",
    "[role=tab]", "button.menu-toggle"
  ].join(",");
  let lastSoundTarget = null;
  document.addEventListener("pointerover", event => {
    if (event.pointerType === "touch") return;
    const target = event.target.closest(hoverSoundTargets);
    if (!target || target === lastSoundTarget || target.contains(event.relatedTarget)) return;
    lastSoundTarget = target;
    playTabHoverSound();
  }, true);
  document.addEventListener("pointerout", event => {
    const target = event.target.closest(hoverSoundTargets);
    if (target && !target.contains(event.relatedTarget) && target === lastSoundTarget) {
      lastSoundTarget = null;
    }
  }, true);
  document.addEventListener("focusin", event => {
    if (event.target.matches(hoverSoundTargets)) playTabHoverSound();
  });
  document.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch" && event.target.closest(hoverSoundTargets)) playTabHoverSound();
  }, { capture: true, passive: true });

  // Shooting-star cursor: bright head, tapered luminous tail and tiny trailing sparks.
  if (matchMedia("(pointer:fine)").matches && !reduceMotion) {
    const cursor = document.createElement("div");
    cursor.className = "shooting-star-cursor";
    cursor.innerHTML = '<span class="cursor-core">✦</span><span class="cursor-tail"></span>';
    body.appendChild(cursor);
    let lastX = 0, lastY = 0, lastEmit = 0;
    addEventListener("pointermove", event => {
      const x = event.clientX, y = event.clientY;
      const dx = x - lastX, dy = y - lastY;
      const angle = Math.atan2(dy, dx) * 180 / Math.PI;
      cursor.style.left = x + "px"; cursor.style.top = y + "px";
      cursor.style.setProperty("--cursor-angle", angle + "deg");
      cursor.classList.add("visible");
      if (performance.now() - lastEmit > 24 && (Math.abs(dx) + Math.abs(dy) > 1)) {
        const tail = document.createElement("i"); tail.className = "cursor-afterglow";
        tail.style.left = x + "px"; tail.style.top = y + "px";
        tail.style.setProperty("--tail-angle", angle + "deg");
        body.appendChild(tail); setTimeout(() => tail.remove(), 520);
        lastEmit = performance.now();
      }
      lastX = x; lastY = y;
    }, { passive: true });
    addEventListener("pointerleave", () => cursor.classList.remove("visible"));
    addEventListener("pointerenter", () => cursor.classList.add("visible"));
  }

  // Minimal cinematic page transition: a soft plum veil and a fine light sweep.
  const transition = document.createElement("div");
  transition.className = "page-transition";
  transition.setAttribute("aria-hidden", "true");
  transition.innerHTML = '<span class="transition-wash"></span><span class="transition-ribbon"></span><span class="transition-sheen"></span>'; 
  body.appendChild(transition);
  $$('a[href]').forEach(link => {
    const href = link.getAttribute("href");
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("http") || link.target === "_blank") return;
    const destination = new URL(href, location.href);
    if (destination.origin !== location.origin || destination.pathname === location.pathname) return;
    link.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (body.classList.contains("leaving")) return;
      body.classList.add("leaving");
      transition.classList.add("active");
      for (let i = 0; i < 42; i++) addSparkle(rand(W * .2, W * .8), rand(H * .2, H * .8), rand(1.1, 1.9));
      let navigated = false;
      const go = () => {
        if (navigated) return;
        navigated = true;
        location.href = link.href;
      };
      transition.querySelector(".transition-wash")?.addEventListener("animationend", go, { once: true });
      setTimeout(go, 1650);
    });
  });

  // A true continuous helical orbit around the character. Only the decorative
  // layer animates; the character image is never transformed on hover.
  const character = $(".character-wrap");
  if (character) {
    const orbitLayer = document.createElement("div");
    orbitLayer.className = "character-spiral";
    orbitLayer.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 30; i++) {
      const star = document.createElement("span");
      star.className = "orbiting-star";
      star.textContent = ["✦", "✧", "⋆", "·", "✳"][i % 5];
      star.style.setProperty("--angle", `${i * 12}deg`);
      star.style.setProperty("--delay", `${-i * .075}s`);
      star.style.setProperty("--radius", `${Math.round(145 + (i % 6) * 18)}px`);
      star.style.setProperty("--scale", `${rand(.65, 1.2).toFixed(2)}`);
      orbitLayer.appendChild(star);
    }
    character.appendChild(orbitLayer);
  }
  const speech = $(".speech");
  const messages = {
    home: "Welcome to my little world ✧", about: "A little about me ✧", work: "Let's explore what I make.",
    projects: "A peek behind the process.", little: "My favourite little things!",
    contact: "Oh, hello there!"
  };
  const speechPositions = {
    home: "speech-right-top",
    about: "speech-right-top",
    work: "speech-work-near",
    projects: "speech-right-mid",
    little: "speech-left-low",
    contact: "speech-hello-near"
  };
  const speechPositionClasses = Object.values(speechPositions);
  // The homepage uses the single header navigation. Hovering its links moves
  // the expression bubble around the outside of Zephyra.
  $$((".homepage .site-header .nav [data-mood]")).forEach(tab => {
    const activate = () => {
      character?.classList.add("spiral-active");
      if (speech) {
        speech.classList.remove(...speechPositionClasses);
        speech.classList.add(speechPositions[tab.dataset.mood] || "speech-right-top");
        speech.textContent = messages[tab.dataset.mood] || "A little magic!";
        speech.classList.add("show");
      }
    };
    const deactivate = () => {
      character?.classList.remove("spiral-active");
      speech?.classList.remove("show");
    };
    tab.addEventListener("mouseenter", activate);
    tab.addEventListener("focus", activate);
    tab.addEventListener("mouseleave", deactivate);
    tab.addEventListener("blur", deactivate);
  });

  // Mobile navigation.
  const menu = $(".menu-toggle"), nav = $(".nav");
  menu?.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menu.setAttribute("aria-expanded", String(open));
    menu.textContent = open ? "×" : "☰";
  });

  // Scroll reveals: no hidden content if reduced motion is requested.
  const revealTargets = $$(".about-copy,.about-art,.manifesto,.work-item,.case,.scrap,.contact-copy,.contact-form,.little-note");
  if ("IntersectionObserver" in window) {
    revealTargets.forEach(el => el.classList.add("reveal"));
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add("visible"); observer.unobserve(entry.target); }
    }), { threshold: .1 });
    revealTargets.forEach(el => observer.observe(el));
  }

  // Editorial typography animates automatically as it enters the viewport;
  // visitors do not need to discover a hidden click interaction.
  const editorialType = $$("h1,h2,h3,.manifesto,.little-note,.home-note strong");
  if ("IntersectionObserver" in window && !reduceMotion) {
    const typeObserver = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      el.classList.add("type-move");
      const rect = el.getBoundingClientRect();
      for (let i = 0; i < 5; i++) addSparkle(rect.left + rand(0, rect.width), rect.top + rand(0, rect.height), 1.05);
      setTimeout(() => el.classList.remove("type-move"), 900);
      typeObserver.unobserve(el);
    }), { threshold: .45 });
    editorialType.forEach(el => typeObserver.observe(el));
  }

  // Work gallery filters and project detail modal.
  const items = $$(".work-item"), filters = $$(".filter"), modal = $(".project-modal");
  filters.forEach(button => button.addEventListener("click", () => {
    filters.forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    items.forEach(item => {
      const show = button.dataset.filter === "all" || item.dataset.category.includes(button.dataset.filter);
      item.style.display = show ? "" : "none";
      if (show) item.animate([{ opacity: 0, transform: "translateY(18px) scale(.98)" }, { opacity: 1, transform: "none" }],
        { duration: 430, easing: "cubic-bezier(.2,.75,.2,1)" });
    });
  }));
  items.forEach(item => item.addEventListener("click", () => {
    if (!modal) return;
    $(".modal-box h2", modal).textContent = item.dataset.title;
    $(".modal-description", modal).textContent = item.dataset.description;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
  }));
  function closeModal() { modal?.classList.remove("open"); modal?.setAttribute("aria-hidden", "true"); }
  $(".modal-close")?.addEventListener("click", closeModal);
  modal?.addEventListener("click", event => { if (event.target === modal) closeModal(); });
  addEventListener("keydown", event => { if (event.key === "Escape") closeModal(); });

  // Contact form: show an on-page success response instead of redirecting away.
  // This front-end demo confirms the interaction; real email delivery needs a backend/service.
  $("#contactForm")?.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    form.classList.add("contact-form--success");
    form.innerHTML = `
      <div class="contact-success" role="status" aria-live="polite">
        <span class="contact-success__spark" aria-hidden="true">✧</span>
        <p class="section-label">NOTE SENT ✳</p>
        <h2>Your note has<br><em>landed!</em></h2>
        <p>Thank you for reaching out. Your note means a lot — Zephyra would love to hear from you.</p>
        <span class="contact-success__signoff">Talk soon, maybe? ♡</span>
        <button type="button" class="contact-success__again">Send another note ↗</button>
      </div>`;
    const again = $(".contact-success__again", form);
    again?.addEventListener("click", () => location.reload());
    if (!reduceMotion) {
      const rect = form.getBoundingClientRect();
      for (let i = 0; i < 28; i++) {
        addSparkle(rand(rect.left + 12, rect.right - 12), rand(rect.top + 12, rect.bottom - 12), rand(1.1, 1.8));
      }
    }
  });

  // V37: staggered, letter-by-letter heading motion inspired by the reference.
  const motionHeadings = $$("h1,h2,h3,h4,.page-title,.manifesto,.little-note,.home-note strong");
  motionHeadings.forEach((heading, headingIndex) => {
    if (heading.dataset.letterMotion === "ready") return;
    heading.dataset.letterMotion = "ready";
    const originalLabel = heading.textContent.trim().replace(/\s+/g, " ");
    if (!originalLabel) return;
    heading.setAttribute("aria-label", originalLabel);

    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) {
      if (walker.currentNode.nodeValue.trim()) textNodes.push(walker.currentNode);
    }
    textNodes.forEach(node => {
      const fragment = document.createDocumentFragment();
      [...node.nodeValue].forEach((character, index) => {
        if (/\s/.test(character)) {
          fragment.append(document.createTextNode(character));
        } else {
          const letter = document.createElement("span");
          letter.className = "zephyra-heading-letter";
          letter.setAttribute("aria-hidden", "true");
          letter.textContent = character;
          letter.style.setProperty("--letter-index", index);
          fragment.append(letter);
        }
      });
      node.parentNode.replaceChild(fragment, node);
    });

    // Mouse-led letter dance: each character leans and bobs toward the pointer.
    const letters = $$(".zephyra-heading-letter", heading);
    if (!reduceMotion && letters.length) {
      const moveLetters = event => {
        const radius = 175;
        letters.forEach((letter, index) => {
          const rect = letter.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dx = event.clientX - cx;
          const dy = event.clientY - cy;
          const distance = Math.hypot(dx, dy);
          const strength = Math.max(0, 1 - distance / radius);
          const wave = Math.sin((index * 0.72) + (event.clientX / 42)) * 2.2 * strength;
          const x = (dx / (distance || 1)) * 8 * strength;
          const y = (dy / (distance || 1)) * 7 * strength + wave;
          const tilt = Math.max(-13, Math.min(13, dx * 0.10)) * strength;
          letter.style.setProperty("--dance-x", `${x.toFixed(2)}px`);
          letter.style.setProperty("--dance-y", `${y.toFixed(2)}px`);
          letter.style.setProperty("--dance-tilt", `${tilt.toFixed(2)}deg`);
          letter.style.setProperty("--dance-scale", (1 + strength * 0.075).toFixed(3));
        });
      };
      heading.addEventListener("pointerenter", moveLetters);
      heading.addEventListener("pointermove", moveLetters);
      heading.addEventListener("pointerleave", () => {
        letters.forEach(letter => {
          letter.style.setProperty("--dance-x", "0px");
          letter.style.setProperty("--dance-y", "0px");
          letter.style.setProperty("--dance-tilt", "0deg");
          letter.style.setProperty("--dance-scale", "1");
        });
      });
    }

    // A small spring-like entrance when each page loads.
    if (!reduceMotion) {
      heading.classList.add("heading-arrive");
      heading.style.setProperty("--heading-index", headingIndex % 5);
      setTimeout(() => heading.classList.remove("heading-arrive"), 900);
    }
  });

})();

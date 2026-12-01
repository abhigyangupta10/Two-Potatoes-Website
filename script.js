const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Nav: shadow once the page moves, menu button on small screens ----------
const nav = document.querySelector(".nav");
const toggle = document.querySelector(".nav__toggle");
if (nav) {
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      nav.classList.toggle("is-scrolled", window.scrollY > 8);
      ticking = false;
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const setMenu = (open) => {
    nav.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  toggle.addEventListener("click", () => setMenu(!nav.classList.contains("is-open")));
  nav.querySelectorAll(".nav__links a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("is-open")) {
      setMenu(false);
      toggle.focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (nav.classList.contains("is-open") && !nav.contains(e.target)) setMenu(false);
  });
}

// ---------- Videos: only the ones near the screen load and play ----------
const videos = document.querySelectorAll("video:not(.player__video)");
const onScreen = new Set();
let videosOnHold = false; // true while the pop-up player has the screen
const play = (v) => {
  if (videosOnHold) return;
  v.muted = true;
  v.play().catch(() => {});
};

if (videos.length) {
  const videoObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (isIntersecting) {
          onScreen.add(target);
          if (!document.hidden) play(target);
        } else {
          onScreen.delete(target);
          target.pause();
        }
      });
    },
    { rootMargin: "150px 150px" }
  );
  videos.forEach((v) => videoObserver.observe(v));

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) videos.forEach((v) => v.pause());
    else onScreen.forEach(play);
  });
  // some browsers block autoplay until the first tap
  window.addEventListener("pointerdown", () => onScreen.forEach(play), { once: true });
}

// ---------- Hero rail: drag sideways with a mouse (touch scrolls natively) ----------
const rail = document.querySelector(".rail");
if (rail) {
  let startX = 0;
  let startScroll = 0;
  let dragging = false;
  let moved = false;

  rail.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startScroll = rail.scrollLeft;
  });
  window.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 6) {
      moved = true;
      rail.classList.add("is-dragging");
    }
    if (moved) rail.scrollLeft = startScroll - dx;
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    if (!moved) return;
    // let snapping settle on the nearest card after the drag
    const left = rail.scrollLeft;
    rail.classList.remove("is-dragging");
    rail.scrollLeft = left;
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  // a drag must not count as a click on a card
  rail.addEventListener("click", (e) => {
    if (moved) {
      e.preventDefault();
      e.stopPropagation();
      moved = false;
    }
  }, true);
}

// ---------- Industries marquee: only runs while it is on screen ----------
const marquee = document.querySelector(".marquee");
if (marquee && !reduceMotion) {
  new IntersectionObserver(([entry]) => marquee.classList.toggle("is-on", entry.isIntersecting)).observe(marquee);
}

// ---------- Scroll reveal: elements already on screen are never hidden ----------
const reveals = document.querySelectorAll(".reveal");
if (reveals.length && !reduceMotion && "IntersectionObserver" in window) {
  const vh = window.innerHeight;
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        // small stagger for siblings that arrive together
        const siblings = [...el.parentElement.children].filter((c) => c.classList.contains("is-pre"));
        const i = Math.max(0, siblings.indexOf(el));
        el.style.transitionDelay = `${Math.min(i, 5) * 70}ms`;
        el.classList.remove("is-pre");
        el.addEventListener("transitionend", () => (el.style.transitionDelay = ""), { once: true });
        revealObserver.unobserve(el);
      });
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
  );
  reveals.forEach((el) => {
    if (el.getBoundingClientRect().top > vh * 0.92) {
      el.classList.add("is-pre");
      revealObserver.observe(el);
    }
  });
}

// ---------- Pop-up player: a card opens its film with sound ----------
// The card shows Assets/Videos/web/X.mp4 muted; its film is Assets/Videos/play/<size>/X.mp4.
// One <video> serves every card and the background videos pause while it plays.
const player = document.querySelector(".player");
if (player) {
  const film = player.querySelector(".player__video");
  const spinner = player.querySelector(".player__spinner");
  const reel = player.querySelector(".player__reel");
  const firstSlide = player.querySelector(".player__slide");
  const title = player.querySelector(".player__title");
  const prev = player.querySelector(".player__step--prev");
  const next = player.querySelector(".player__step--next");
  const hint = player.querySelector(".player__hint");
  const root = document.documentElement;
  const net = navigator.connection;

  // 1080p on big screens, 720p on phones, 480p on data saver and slow connections.
  // A film that stalls steps down a size, and stays down for the rest of the visit
  const sizes = ["1080", "720", "480"];
  let lowest = 0;
  const pickSize = () => {
    const phone = Math.max(screen.width, screen.height) < 1100 || navigator.deviceMemory <= 2;
    const slow = net && (net.saveData || /2g/.test(net.effectiveType) || (net.effectiveType === "3g" && net.downlink < 1));
    return sizes[Math.max(slow ? 2 : phone ? 1 : 0, lowest)];
  };

  const filmsOf = (btn) => {
    const names = [btn.dataset.film, ...(btn.dataset.more ? btn.dataset.more.split(",") : [])];
    return names.map((name) => ({
      name: encodeURIComponent(name.trim()),
      poster: `Assets/posters/${encodeURIComponent(name.trim())}.jpg`,
    }));
  };
  const load = ({ name, poster }) => {
    const src = `Assets/Videos/play/${pickSize()}/${name}.mp4`;
    if (film.getAttribute("src") === src) return;
    film.poster = poster;
    film.src = src;
  };

  const start = () => {
    film.play().catch((err) => {
      // sound refused by the browser: play muted, the controls can unmute
      if (err.name !== "NotAllowedError") return;
      film.muted = true;
      film.play().catch(() => {});
    });
  };

  let stallTimer;
  let resumeAt = 0;
  const stepDown = () => {
    const src = film.getAttribute("src");
    const size = sizes.findIndex((s) => src.includes(`/play/${s}/`));
    lowest = size + 1;
    resumeAt = film.currentTime;
    film.src = src.replace(`/play/${sizes[size]}/`, `/play/${sizes[lowest]}/`);
    start();
  };
  const buffering = () => {
    film.parentElement.classList.add("is-loading");
    clearTimeout(stallTimer);
    if (film.getAttribute("src").includes(`/play/${sizes[sizes.length - 1]}/`)) return;
    stallTimer = setTimeout(stepDown, film.currentTime > 0 ? 1000 : 4000);
  };
  const buffered = () => {
    film.parentElement.classList.remove("is-loading");
    clearTimeout(stallTimer);
  };
  film.addEventListener("loadedmetadata", () => {
    if (resumeAt) film.currentTime = resumeAt;
    resumeAt = 0;
  });
  film.addEventListener("waiting", buffering);
  ["playing", "pause", "error"].forEach((type) => film.addEventListener(type, buffered));

  // one slide per film: the <video> sits on the slide in view, posters on the others
  let films = [];
  let current = 0;
  let heading = "";
  const slides = [firstSlide];
  const stageOf = (slide) => slide.querySelector(".player__stage");

  const addSlide = ({ poster }) => {
    const slide = document.createElement("div");
    slide.className = "player__slide";
    slide.innerHTML = '<div class="player__stage"><img class="player__poster" alt="" /></div>';
    slide.querySelector("img").src = poster;
    reel.append(slide);
    slides.push(slide);
  };

  const mark = () => {
    title.textContent = films.length > 1 ? `${heading} ${current + 1}/${films.length}` : heading;
    prev.hidden = current === 0;
    next.hidden = current === films.length - 1;
    hint.hidden = next.hidden;
  };

  const show = (i) => {
    buffered();
    resumeAt = 0;
    film.pause();
    current = i;
    stageOf(slides[i]).append(film, spinner);
    load(films[i]);
    start();
    buffering();
    mark();
  };

  const go = (step) => {
    const slide = slides[current + step];
    if (!slide) return;
    show(current + step);
    reel.scrollTo({ top: slide.offsetTop });
  };

  const onSlide = new IntersectionObserver(
    (entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        const i = slides.indexOf(target);
        if (isIntersecting && i !== current) show(i);
      });
    },
    { root: reel, threshold: 0.6 }
  );

  let wheelAt = 0;
  reel.addEventListener(
    "wheel",
    (e) => {
      if (films.length < 2) return;
      e.preventDefault();
      if (!e.deltaY || e.timeStamp < wheelAt) return;
      wheelAt = e.timeStamp + 700;
      go(Math.sign(e.deltaY));
    },
    { passive: false }
  );

  document.addEventListener("keydown", (e) => {
    if (!player.open) return;
    const step = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (!step || films.length < 2) return;
    e.preventDefault();
    go(step);
  });

  prev.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));

  const open = (btn) => {
    films = filmsOf(btn);
    load(films[0]);
    if (!player.showModal) return window.open(film.src); // browsers older than <dialog>
    reel.style.setProperty("--ratio", btn.dataset.ratio);
    firstSlide.querySelector(".player__poster").src = films[0].poster;
    films.slice(1).forEach(addSlide);
    heading = btn.dataset.title || "";
    mark();
    root.style.setProperty("--scrollbar", `${window.innerWidth - root.clientWidth}px`);
    videosOnHold = true;
    videos.forEach((v) => v.pause());
    player.showModal();
    reel.scrollTo({ top: 0, behavior: "instant" });
    slides.forEach((slide) => onSlide.observe(slide));
    // has to stay inside the click, or browsers block the sound
    film.muted = false;
    start();
    buffering();
  };

  document.querySelectorAll(".card__play").forEach((btn) => {
    // with a mouse the hover buffers the film, so the click starts it right away
    let hoverTimer;
    btn.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse" && !(net && net.saveData)) hoverTimer = setTimeout(() => load(filmsOf(btn)[0]), 200);
    });
    btn.addEventListener("pointerleave", () => clearTimeout(hoverTimer));
    btn.addEventListener("click", () => {
      clearTimeout(hoverTimer);
      open(btn);
    });
  });

  player.querySelector(".player__close").addEventListener("click", () => player.close());
  player.addEventListener("click", (e) => {
    if (!e.target.closest(".player__stage, button")) player.close();
  });
  // every way out ends here: the close button, a click beside the video, Esc, Android back
  player.addEventListener("close", () => {
    buffered();
    resumeAt = 0;
    film.pause();
    onSlide.disconnect();
    stageOf(firstSlide).append(film, spinner);
    slides.splice(1).forEach((slide) => slide.remove());
    films = [];
    current = 0;
    film.removeAttribute("src");
    film.load(); // stops the download and frees the decoder
    videosOnHold = false;
    if (!document.hidden) onScreen.forEach(play);
  });
}

// ---------- Brief form: send to hola@twopotatoes.io via FormSubmit without leaving the page ----------
const brief = document.querySelector(".brief");
if (brief) {
  const status = brief.querySelector(".brief__status");
  const submit = brief.querySelector(".brief__submit");
  const honey = brief.querySelector(".brief__honey");
  const loadedAt = Date.now();
  let lastSent = 0;
  const thanks = "Thanks! We got your application and will be in touch soon.";

  brief.addEventListener("submit", async (e) => {
    e.preventDefault();
    status.className = "brief__status";

    // bots fill the hidden field or submit instantly: pretend it worked, send nothing
    if (honey.value || Date.now() - loadedAt < 3000) {
      brief.reset();
      status.classList.add("is-ok");
      status.textContent = thanks;
      return;
    }
    if (Date.now() - lastSent < 60000) {
      status.classList.add("is-error");
      status.textContent = "Already sent! Please wait a minute before sending again.";
      return;
    }

    status.textContent = "Sending...";
    submit.disabled = true;

    try {
      const res = await fetch("https://formsubmit.co/ajax/hola@twopotatoes.io", {
        method: "POST",
        headers: { Accept: "application/json" },
        body: new FormData(brief),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || String(data.success) === "false") throw new Error(data.message || "Failed");

      lastSent = Date.now();
      brief.reset();
      status.classList.add("is-ok");
      status.textContent = thanks;
    } catch (err) {
      status.classList.add("is-error");
      status.textContent = "Something went wrong. Please email us at hola@twopotatoes.io";
    } finally {
      submit.disabled = false;
    }
  });
}

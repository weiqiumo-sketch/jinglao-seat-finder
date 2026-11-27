(() => {
  "use strict";

  const data = window.SEATING_DATA;
  const byId = (id) => document.getElementById(id);

  const elements = {
    peopleCount: byId("peopleCount"),
    tableCount: byId("tableCount"),
    searchForm: byId("searchForm"),
    nameInput: byId("nameInput"),
    suggestions: byId("suggestions"),
    feedback: byId("feedback"),
    resultCard: byId("resultCard"),
    selectedName: byId("selectedName"),
    tableCode: byId("tableCode"),
    seatCode: byId("seatCode"),
    zoneChip: byId("zoneChip"),
    duplicateNote: byId("duplicateNote"),
    seatNote: byId("seatNote"),
    replayButton: byId("replayButton"),
    emptyState: byId("emptyState"),
    mapViewport: byId("mapViewport"),
    mapCamera: byId("mapCamera"),
    mapWorld: byId("mapWorld"),
    gateMarker: byId("gateMarker"),
    targetMarker: byId("targetMarker"),
    flightRoute: byId("flightRoute"),
    routePath: byId("routePath"),
    flightDot: byId("flightDot"),
    flightHud: byId("flightHud"),
    flightText: byId("flightText"),
    arrivedCard: byId("arrivedCard"),
    arrivedLocation: byId("arrivedLocation"),
    arrivedPerson: byId("arrivedPerson"),
    resetButton: byId("resetButton"),
  };

  if (!data || !Array.isArray(data.people)) {
    elements.feedback.textContent = "座位数据未载入，请刷新页面后重试。";
    elements.feedback.dataset.tone = "error";
    return;
  }

  const normalizedNameSet = new Set(
    (data.meta.duplicateNames || []).map((name) => normalize(name)),
  );
  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const state = {
    selected: null,
    activeSuggestion: -1,
    visibleSuggestions: [],
    worldWidth: 1000,
    worldHeight: 707,
    camera: { x: 0.5, y: 0.5, z: 1, tilt: 0, yaw: 0 },
    flightToken: 0,
    isFlying: false,
  };

  elements.peopleCount.textContent = String(data.meta.people);
  elements.tableCount.textContent = String(data.meta.tables);
  elements.gateMarker.style.left = `${data.gate.x * 100}%`;
  elements.gateMarker.style.top = `${data.gate.y * 100}%`;
  elements.routePath.setAttribute("pathLength", "1");

  function normalize(value) {
    return String(value || "")
      .replace(/\s+/g, "")
      .toLowerCase();
  }

  function padSeat(seat) {
    return String(seat).padStart(2, "0");
  }

  function locationLabel(person) {
    return `${Number(person.t)}号台 · ${padSeat(person.s)}号位`;
  }

  function scorePerson(person, query) {
    const name = normalize(person.name);
    const table = normalize(person.t);
    const compactLocation = normalize(`${Number(person.t)}号台${person.s}号位`);
    const dashLocation = `${Number(person.t)}-${person.s}`;

    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    if (name.includes(query)) return 2;
    if (table === query) return 3;
    if (compactLocation.includes(query) || dashLocation.includes(query)) return 4;
    return -1;
  }

  function searchPeople(rawQuery) {
    const query = normalize(rawQuery);
    if (!query) return [];

    return data.people
      .map((person) => ({ person, score: scorePerson(person, query) }))
      .filter((entry) => entry.score >= 0)
      .sort(
        (left, right) =>
          left.score - right.score ||
          left.person.t.localeCompare(right.person.t) ||
          left.person.s - right.person.s ||
          left.person.name.localeCompare(right.person.name, "zh-CN"),
      )
      .map((entry) => entry.person);
  }

  function setFeedback(message = "", tone = "") {
    elements.feedback.textContent = message;
    if (tone) {
      elements.feedback.dataset.tone = tone;
    } else {
      delete elements.feedback.dataset.tone;
    }
  }

  function hideSuggestions() {
    elements.suggestions.hidden = true;
    elements.nameInput.setAttribute("aria-expanded", "false");
    elements.nameInput.removeAttribute("aria-activedescendant");
    state.activeSuggestion = -1;
    state.visibleSuggestions = [];
  }

  function setActiveSuggestion(index) {
    if (!state.visibleSuggestions.length) return;

    const buttons = [...elements.suggestions.querySelectorAll(".suggestion-button")];
    state.activeSuggestion =
      (index + state.visibleSuggestions.length) % state.visibleSuggestions.length;

    buttons.forEach((button, buttonIndex) => {
      const isActive = buttonIndex === state.activeSuggestion;
      button.setAttribute("aria-selected", String(isActive));
      if (isActive) {
        elements.nameInput.setAttribute("aria-activedescendant", button.id);
        button.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function renderSuggestions(people, query) {
    elements.suggestions.replaceChildren();
    state.visibleSuggestions = people.slice(0, 12);
    state.activeSuggestion = -1;

    if (!state.visibleSuggestions.length) {
      hideSuggestions();
      return;
    }

    state.visibleSuggestions.forEach((person, index) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      const name = document.createElement("span");
      const seat = document.createElement("span");

      button.type = "button";
      button.className = "suggestion-button";
      button.id = `suggestion-${index}`;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", "false");
      name.className = "suggestion-name";
      seat.className = "suggestion-seat";
      name.textContent = person.name;
      seat.textContent = locationLabel(person);
      button.append(name, seat);
      button.addEventListener("click", () => selectPerson(person));
      item.append(button);
      elements.suggestions.append(item);
    });

    if (people.length > state.visibleSuggestions.length) {
      const more = document.createElement("li");
      more.className = "suggestion-more";
      more.textContent = `还有 ${people.length - state.visibleSuggestions.length} 条结果，请输入更完整的姓名`;
      elements.suggestions.append(more);
    }

    elements.suggestions.hidden = false;
    elements.nameInput.setAttribute("aria-expanded", "true");

    if (query) {
      const count = people.length;
      setFeedback(
        count === 1 ? "找到 1 条座位记录" : `找到 ${count} 条结果，请选择对应座位`,
        "success",
      );
    }
  }

  function selectPerson(person) {
    const table = data.tables[person.t];
    if (!table) {
      setFeedback(`暂未找到 ${person.t} 号台的地图位置。`, "error");
      return;
    }

    state.selected = person;
    elements.nameInput.value = person.name;
    hideSuggestions();
    setFeedback("已找到座位，正在生成寻座路线。", "success");

    elements.selectedName.textContent = person.name;
    elements.tableCode.textContent = person.t;
    elements.seatCode.textContent = padSeat(person.s);
    elements.zoneChip.textContent = table.zone;
    elements.emptyState.hidden = true;
    elements.resultCard.hidden = false;

    const isDuplicate = normalizedNameSet.has(normalize(person.name));
    elements.duplicateNote.hidden = !isDuplicate;
    elements.duplicateNote.textContent = isDuplicate
      ? "此姓名有多个座位，当前定位以所选台号和位号为准。"
      : "";

    const noteText = person.note ? `备注：${person.note}` : "";
    elements.seatNote.hidden = !noteText;
    elements.seatNote.textContent = noteText;

    if (window.matchMedia("(max-width: 980px)").matches) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          elements.mapViewport
            .closest(".map-panel")
            .scrollIntoView({
              behavior: prefersReducedMotion ? "auto" : "smooth",
              block: "start",
            });
        });
      });
    }

    flyToPerson(person);
  }

  function fitWorld() {
    const rect = elements.mapViewport.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const imageAspect = data.meta.imageWidth / data.meta.imageHeight;
    let width = rect.width;
    let height = width / imageAspect;

    if (height > rect.height) {
      height = rect.height;
      width = height * imageAspect;
    }

    state.worldWidth = width;
    state.worldHeight = height;
    elements.mapWorld.style.width = `${width}px`;
    elements.mapWorld.style.height = `${height}px`;
    applyCamera(state.camera);
  }

  function applyCamera(camera) {
    const rect = elements.mapViewport.getBoundingClientRect();
    const focusX = camera.x * state.worldWidth;
    const focusY = camera.y * state.worldHeight;
    const translateX = rect.width / 2 - focusX * camera.z;
    const translateY = rect.height / 2 - focusY * camera.z;

    state.camera = { ...camera };
    elements.mapCamera.style.transform =
      `translate3d(${translateX}px, ${translateY}px, 0) scale3d(${camera.z}, ${camera.z}, 1)`;
    elements.mapWorld.style.setProperty("--tilt", `${camera.tilt || 0}deg`);
    elements.mapWorld.style.setProperty("--yaw", `${camera.yaw || 0}deg`);
  }

  function cancelFlight() {
    state.flightToken += 1;
    state.isFlying = false;
    document.body.classList.remove("is-flying");
    elements.flightHud.hidden = true;
    elements.flightDot.hidden = true;
    elements.flightRoute.classList.remove("is-drawing");
    elements.routePath.style.strokeDashoffset = "1";
  }

  function wait(milliseconds, token) {
    return new Promise((resolve) => {
      window.setTimeout(() => resolve(token === state.flightToken), milliseconds);
    });
  }

  function easeInOutCubic(value) {
    return value < 0.5
      ? 4 * value * value * value
      : 1 - Math.pow(-2 * value + 2, 3) / 2;
  }

  function lerp(start, end, progress) {
    return start + (end - start) * progress;
  }

  function tweenCamera(target, duration, token) {
    return new Promise((resolve) => {
      const start = { ...state.camera };
      const startTime = performance.now();

      function frame(now) {
        if (token !== state.flightToken) {
          resolve(false);
          return;
        }

        const linear = Math.min(1, (now - startTime) / duration);
        const progress = easeInOutCubic(linear);
        applyCamera({
          x: lerp(start.x, target.x, progress),
          y: lerp(start.y, target.y, progress),
          z: lerp(start.z, target.z, progress),
          tilt: lerp(start.tilt || 0, target.tilt || 0, progress),
          yaw: lerp(start.yaw || 0, target.yaw || 0, progress),
        });

        if (linear < 1) {
          requestAnimationFrame(frame);
        } else {
          resolve(true);
        }
      }

      requestAnimationFrame(frame);
    });
  }

  function cubicPoint(start, controlA, controlB, end, progress) {
    const inverse = 1 - progress;
    return {
      x:
        inverse ** 3 * start.x +
        3 * inverse ** 2 * progress * controlA.x +
        3 * inverse * progress ** 2 * controlB.x +
        progress ** 3 * end.x,
      y:
        inverse ** 3 * start.y +
        3 * inverse ** 2 * progress * controlA.y +
        3 * inverse * progress ** 2 * controlB.y +
        progress ** 3 * end.y,
    };
  }

  function animateFlightPath(target, token) {
    const gate = data.gate;
    const deltaX = target.x - gate.x;
    const deltaY = target.y - gate.y;
    const controlA = {
      x: gate.x + deltaX * 0.2,
      y: gate.y + deltaY * 0.04 - 0.12,
    };
    const controlB = {
      x: target.x - deltaX * 0.16,
      y: target.y + deltaY * 0.06 + 0.11,
    };
    const duration = prefersReducedMotion ? 220 : 4600;
    const startingZoom = window.innerWidth <= 680 ? 2.55 : 2.15;
    const targetZoom = window.innerWidth <= 680 ? 6.1 : 4.9;
    const startTime = performance.now();

    elements.flightRoute.style.setProperty("--flight-duration", `${duration}ms`);
    elements.routePath.setAttribute(
      "d",
      `M ${gate.x} ${gate.y} C ${controlA.x} ${controlA.y}, ${controlB.x} ${controlB.y}, ${target.x} ${target.y}`,
    );
    elements.routePath.style.strokeDashoffset = "1";
    elements.flightRoute.hidden = false;
    elements.flightDot.hidden = false;
    void elements.routePath.getBoundingClientRect();
    elements.flightRoute.classList.add("is-drawing");

    return new Promise((resolve) => {
      function frame(now) {
        if (token !== state.flightToken) {
          resolve(false);
          return;
        }

        const linear = Math.min(1, (now - startTime) / duration);
        const progress = easeInOutCubic(linear);
        const point = cubicPoint(gate, controlA, controlB, target, progress);
        const zoom = lerp(startingZoom, targetZoom, progress);
        const tilt = lerp(7.5, 0, progress) + Math.sin(progress * Math.PI) * 2.2;
        const yaw = lerp(-1.2, 0, progress);

        applyCamera({ x: point.x, y: point.y, z: zoom, tilt, yaw });
        elements.flightDot.style.left = `${point.x * 100}%`;
        elements.flightDot.style.top = `${point.y * 100}%`;

        if (linear > 0.36 && linear < 0.72) {
          elements.flightText.textContent = "正在飞越席区";
        } else if (linear >= 0.72) {
          elements.flightText.textContent = "即将到达目标桌位";
        }

        if (linear < 1) {
          requestAnimationFrame(frame);
        } else {
          resolve(true);
        }
      }

      requestAnimationFrame(frame);
    });
  }

  async function flyToPerson(person) {
    const table = data.tables[person.t];
    if (!table) return;

    cancelFlight();
    const token = state.flightToken;
    state.isFlying = true;
    document.body.classList.add("is-flying");
    elements.targetMarker.hidden = true;
    elements.arrivedCard.hidden = true;
    elements.flightHud.hidden = false;
    elements.flightText.textContent = "正在从学校正门出发";
    setFeedback("正在播放寻座动画。", "");

    const overview = { x: 0.5, y: 0.5, z: 1, tilt: 0, yaw: 0 };
    if (Math.abs(state.camera.z - 1) > 0.05) {
      const returned = await tweenCamera(
        overview,
        prefersReducedMotion ? 80 : 520,
        token,
      );
      if (!returned) return;
    }

    const gateScale = window.innerWidth <= 680 ? 2.45 : 2.05;
    const reachedGate = await tweenCamera(
      {
        x: data.gate.x,
        y: data.gate.y,
        z: gateScale,
        tilt: 3.5,
        yaw: -0.4,
      },
      prefersReducedMotion ? 100 : 900,
      token,
    );
    if (!reachedGate) return;

    elements.flightText.textContent = "已到学校正门，准备进入场地";
    const mayContinue = await wait(prefersReducedMotion ? 30 : 520, token);
    if (!mayContinue) return;

    elements.flightText.textContent = "正在从学校正门飞往目标桌位";
    const arrived = await animateFlightPath(table, token);
    if (!arrived) return;

    elements.targetMarker.style.left = `${table.x * 100}%`;
    elements.targetMarker.style.top = `${table.y * 100}%`;
    elements.targetMarker.hidden = false;
    elements.flightDot.hidden = true;
    elements.flightHud.hidden = true;
    elements.arrivedLocation.textContent = locationLabel(person);
    elements.arrivedPerson.textContent = person.name;
    elements.arrivedCard.hidden = false;
    elements.flightText.textContent = "已到达目标桌位";
    state.isFlying = false;
    document.body.classList.remove("is-flying");
    setFeedback(
      `已定位到 ${locationLabel(person)}，目标桌位正在闪烁。`,
      "success",
    );
  }

  function resetMap() {
    cancelFlight();
    elements.targetMarker.hidden = true;
    elements.arrivedCard.hidden = true;
    elements.flightRoute.hidden = true;
    elements.flightRoute.classList.remove("is-drawing");
    elements.routePath.style.strokeDashoffset = "1";
    state.flightToken += 1;
    applyCamera({ x: 0.5, y: 0.5, z: 1, tilt: 0, yaw: 0 });
    setFeedback(
      state.selected ? "已返回全图，可再次播放寻座动画。" : "",
      state.selected ? "success" : "",
    );
  }

  elements.searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = elements.nameInput.value.trim();
    if (!query) {
      setFeedback("请输入姓名后再查找。", "error");
      elements.nameInput.focus();
      return;
    }

    const results = searchPeople(query);
    if (!results.length) {
      hideSuggestions();
      setFeedback(`未找到“${query}”的座位记录，请检查姓名是否输入正确。`, "error");
      return;
    }

    if (results.length === 1) {
      selectPerson(results[0]);
      return;
    }

    renderSuggestions(results, query);
    const exactMatches = results.filter(
      (person) => normalize(person.name) === normalize(query),
    );
    const message = exactMatches.length
      ? `找到 ${exactMatches.length} 个同名座位，请按台号和位号选择。`
      : `找到 ${results.length} 条结果，请选择对应姓名和座位。`;
    setFeedback(message, "success");
  });

  elements.nameInput.addEventListener("input", () => {
    const query = elements.nameInput.value.trim();
    if (!query) {
      hideSuggestions();
      setFeedback("");
      return;
    }

    const results = searchPeople(query);
    if (results.length) {
      renderSuggestions(results, query);
    } else {
      hideSuggestions();
      setFeedback(`未找到“${query}”的座位记录。`, "error");
    }
  });

  elements.nameInput.addEventListener("keydown", (event) => {
    if (event.isComposing) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (state.visibleSuggestions.length) {
        event.preventDefault();
        setActiveSuggestion(
          state.activeSuggestion + (event.key === "ArrowDown" ? 1 : -1),
        );
      }
      return;
    }

    if (event.key === "Enter" && state.activeSuggestion >= 0) {
      event.preventDefault();
      selectPerson(state.visibleSuggestions[state.activeSuggestion]);
      return;
    }

    if (event.key === "Escape") {
      hideSuggestions();
    }
  });

  elements.replayButton.addEventListener("click", () => {
    if (state.selected) flyToPerson(state.selected);
  });

  elements.resetButton.addEventListener("click", resetMap);

  document.addEventListener("pointerdown", (event) => {
    if (!elements.searchForm.contains(event.target)) {
      hideSuggestions();
    }
  });

  let resizeFrame = 0;
  const resizeObserver = new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (state.isFlying) {
        cancelFlight();
        applyCamera({ x: 0.5, y: 0.5, z: 1, tilt: 0, yaw: 0 });
      }
      fitWorld();
    });
  });

  resizeObserver.observe(elements.mapViewport);
  fitWorld();
  applyCamera({ x: 0.5, y: 0.5, z: 1, tilt: 0, yaw: 0 });
})();

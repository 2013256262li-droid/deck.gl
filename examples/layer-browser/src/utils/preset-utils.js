// deck.gl
// SPDX-License-Identifier: MIT
// Copyright (c) vis.gl contributors

const PRESETS_STORAGE_KEY = 'deckgl-layer-browser-presets';
const URL_PARAM_KEY = 'state';

export function getDefaultState() {
  return {
    activeExamples: {
      ScatterplotLayer: true
    },
    settings: {
      shadow: false,
      postProcessing: false,
      orthographic: false,
      multiview: false,
      infovis: false,
      useDevicePixels: true,
      pickingRadius: 0,
      drawPickingColors: false,
      interleaved: true,
      separation: 0,
      rotationZ: 0,
      rotationX: 0
    },
    enableDepthPickOnClick: false,
    shakeCamera: false
  };
}

export function getPresets() {
  try {
    const stored = localStorage.getItem(PRESETS_STORAGE_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch (e) {
    console.warn('Failed to load presets from localStorage:', e);
    return {};
  }
}

export function savePreset(name, state) {
  const presets = getPresets();
  presets[name] = {
    activeExamples: state.activeExamples,
    settings: state.settings,
    timestamp: Date.now()
  };
  localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  return presets;
}

export function loadPreset(name) {
  const presets = getPresets();
  return presets[name] || null;
}

export function deletePreset(name) {
  const presets = getPresets();
  delete presets[name];
  localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  return presets;
}

export function renamePreset(oldName, newName) {
  const presets = getPresets();
  if (presets[oldName] && !presets[newName]) {
    presets[newName] = presets[oldName];
    delete presets[oldName];
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  }
  return presets;
}

export function encodeStateToURL(state) {
  const stateToEncode = {
    activeExamples: state.activeExamples,
    settings: state.settings
  };
  
  try {
    const jsonString = JSON.stringify(stateToEncode);
    const base64 = btoa(unescape(encodeURIComponent(jsonString)));
    return base64;
  } catch (e) {
    console.warn('Failed to encode state to URL:', e);
    return null;
  }
}

export function decodeStateFromURL(urlParam) {
  if (!urlParam) return null;
  
  try {
    const jsonString = decodeURIComponent(escape(atob(urlParam)));
    const decoded = JSON.parse(jsonString);
    return {
      activeExamples: decoded.activeExamples,
      settings: decoded.settings
    };
  } catch (e) {
    console.warn('Failed to decode state from URL:', e);
    return null;
  }
}

export function getURLState() {
  const urlParams = new URLSearchParams(window.location.search);
  const stateParam = urlParams.get(URL_PARAM_KEY);
  return decodeStateFromURL(stateParam);
}

export function updateURLWithState(state) {
  const encoded = encodeStateToURL(state);
  if (encoded) {
    const url = new URL(window.location.href);
    url.searchParams.set(URL_PARAM_KEY, encoded);
    window.history.replaceState({}, '', url.toString());
  }
}

export function clearURLState() {
  const url = new URL(window.location.href);
  url.searchParams.delete(URL_PARAM_KEY);
  window.history.replaceState({}, '', url.toString());
}

export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

export function mergeWithDefaultState(partialState) {
  const defaultState = getDefaultState();
  return {
    ...defaultState,
    ...partialState,
    activeExamples: partialState.activeExamples || defaultState.activeExamples,
    settings: {
      ...defaultState.settings,
      ...(partialState.settings || {})
    }
  };
}

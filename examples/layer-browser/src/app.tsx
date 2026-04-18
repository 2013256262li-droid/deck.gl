// deck.gl
// SPDX-License-Identifier: MIT
// Copyright (c) vis.gl contributors

/* global window */

// deck.gl ES6 components
import {
  MapView,
  FirstPersonView,
  OrbitView,
  AmbientLight,
  DirectionalLight,
  LightingEffect,
  PostProcessEffect
} from '@deck.gl/core';
import {SolidPolygonLayer} from '@deck.gl/layers';

import React, {PureComponent} from 'react';
import autobind from 'react-autobind';

import {Matrix4} from '@math.gl/core';

import LayerSelector from './components/layer-selector';
import LayerControls from './components/layer-controls';

import LAYER_CATEGORIES from './examples';
import Map from './map';

import {ink} from '@luma.gl/effects';

const AMBIENT_LIGHT = new AmbientLight({
  color: [255, 255, 255],
  intensity: 1.2
});

const DIRECTIONAL_LIGHT = new DirectionalLight({
  color: [255, 255, 255],
  intensity: 3.0,
  direction: [-3, -1, -9]
});

const DIRECTIONAL_LIGHT_SHADOW = new DirectionalLight({
  color: [255, 255, 255],
  intensity: 3.0,
  direction: [-3, -1, -9],
  _shadow: true
});

const GLOBAL_LIGHTING = new LightingEffect({
  AMBIENT_LIGHT,
  DIRECTIONAL_LIGHT
});

const GLOBAL_LIGHTING_WITH_SHADOW = new LightingEffect({
  AMBIENT_LIGHT,
  DIRECTIONAL_LIGHT_SHADOW
});

const POST_PROCESS = new PostProcessEffect(ink, {strength: 0.5});

const LAND_COVER = [
  [
    [-122.3, 37.7],
    [-122.3, 37.9],
    [-122.6, 37.9],
    [-122.6, 37.7]
  ]
];

// ---- View ---- //
export default class App extends PureComponent {
  constructor(props) {
    super(props);
    autobind(this);

    this.state = props.state || {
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

        // Model matrix manipulation
        separation: 0,
        rotationZ: 0,
        rotationX: 0

        // immutable: false,
        // Effects are experimental for now. Will be enabled in the future
        // effects: false,
      },

      enableDepthPickOnClick: false,
      shakeCamera: false, // Shake camera to force rendering every frame

      selected: null,
      selectedLayerId: null,
      selectedObjectIndex: null
    };

    this.mapRef = React.createRef();
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevState !== this.state) {
      this.props.onStateChange(this.state);
    }
  }

  _getSize() {
    return {width: window.innerWidth, height: window.innerHeight};
  }

  _onToggleLayer(exampleName, example) {
    const activeExamples = {...this.state.activeExamples};
    activeExamples[exampleName] = !activeExamples[exampleName];
    this.setState({activeExamples});
  }

  _onUpdateLayerSettings(exampleName, settings) {
    const activeExamples = {...this.state.activeExamples};
    activeExamples[exampleName] = {
      ...activeExamples[exampleName],
      ...settings
    };
    this.setState({activeExamples});
  }

  _onUpdateContainerSettings(settings) {
    this.setState({settings});
  }

  _onPickObjects() {
    const {width, height} = this._getSize();
    this.mapRef.current.pickObjects({x: 0, y: 0, width, height});
  }

  _multiDepthPick({x, y}) {
    this.mapRef.current.pickMultipleObjects({x, y, unproject3D: true});
  }

  _onSelectObject(info) {
    if (info && info.object && info.layer) {
      this.setState({
        selected: info,
        selectedLayerId: info.layer.id,
        selectedObjectIndex: info.index
      });
    } else {
      this.setState({
        selected: null,
        selectedLayerId: null,
        selectedObjectIndex: null
      });
    }
  }

  _onClearSelection() {
    this.setState({
      selected: null,
      selectedLayerId: null,
      selectedObjectIndex: null
    });
  }

  _renderExampleLayer(example, settings, index) {
    const {layer: Layer, props, getData, initialize, isInitialized} = example;
    const {selectedLayerId, selectedObjectIndex} = this.state;

    if (getData && !props.data) {
      props.data = getData();
    }

    if (initialize && !isInitialized) {
      initialize();
      example.isInitialized = true;
    }

    const layerProps = Object.assign({}, props, settings);
    Object.assign(layerProps, {
      modelMatrix: this._getModelMatrix(index, layerProps.coordinateSystem)
    });

    const layer = new Layer(layerProps);

    if (selectedLayerId === layer.id && Number.isFinite(selectedObjectIndex)) {
      layerProps.highlightedObjectIndex = selectedObjectIndex;
      return new Layer(layerProps);
    }

    return layer;
  }

  /* eslint-disable max-depth */
  _renderExamples() {
    let index = 1;
    const layers = [
      // the ground - for shadows to drop on
      // new SolidPolygonLayer({
      //   id: 'ground',
      //   data: LAND_COVER,
      //   getPolygon: f => f,
      //   extruded: false,
      //   filled: true,
      //   getFillColor: [0, 0, 0, 0]
      // })
    ];
    const {activeExamples} = this.state;

    for (const categoryName of Object.keys(LAYER_CATEGORIES)) {
      for (const exampleName of Object.keys(LAYER_CATEGORIES[categoryName])) {
        const settings = activeExamples[exampleName];
        // An example is a function that returns a DeckGL layer instance
        if (settings) {
          const example = LAYER_CATEGORIES[categoryName][exampleName];
          const layer = this._renderExampleLayer(example, settings, index++);

          if (typeof settings !== 'object') {
            activeExamples[exampleName] = LayerControls.getSettings(layer.props, example.props);
          }

          layers.push(layer);
        }
      }
    }
    return layers;
  }
  /* eslint-enable max-depth */

  _getModelMatrix(index, coordinateSystem) {
    const {
      settings: {separation}
    } = this.state;
    const modelMatrix = new Matrix4().translate([0, 0, 5 * index * separation]);

    switch (coordinateSystem) {
      case 'meter-offsets':
      case 'cartesian':
        const {
          settings: {rotationZ, rotationX}
        } = this.state;
        modelMatrix.rotateZ(index * rotationZ * Math.PI);
        modelMatrix.rotateX(index * rotationX * Math.PI);
        break;
      default:
      // Rotations don't work well for layers in lng lat coordinates
      // since the origin is far away.
      // We could rotate around current view point...
    }

    return modelMatrix;
  }

  _getViews() {
    const {infovis, multiview, orthographic} = this.state.settings;
    let views;

    if (infovis) {
      views = new OrbitView({
        id: 'infovis',
        controller: true,
        fov: 50,
        minZoom: 0,
        maxZoom: 20
      });
    } else if (multiview) {
      views = [
        new FirstPersonView({
          id: 'first-person',
          height: '50%',
          viewState: {id: 'basemap', position: [0, 0, 50]}
        }),
        new MapView({
          id: 'basemap',
          controller: true,
          y: '50%',
          height: '50%',
          position: [0, 0, 0],
          orthographic
        })
      ];
    } else {
      views = new MapView({
        id: 'basemap',
        controller: true,
        position: [0, 0, 0],
        repeat: true,
        orthographic
      });
    }
    return views;
  }

  _getEffects() {
    // TODO
    const {shadow, postProcessing} = this.state.settings;

    return [
      shadow ? GLOBAL_LIGHTING_WITH_SHADOW : GLOBAL_LIGHTING,
      postProcessing && POST_PROCESS
    ].filter(Boolean);
  }

  render() {
    const {settings, activeExamples, selected} = this.state;

    return (
      <div>
        <Map
          ref={this.mapRef}
          layers={this._renderExamples()}
          onClick={this.state.enableDepthPickOnClick ? this._multiDepthPick : this._onSelectObject}
          views={this._getViews()}
          effects={this._getEffects()}
          settings={settings}
          shakeCamera={this.state.shakeCamera}
          selected={selected}
        />
        <div id="control-panel">
          <div
            style={{
              padding: '10px 20px',
              backgroundColor: selected ? '#fff3e0' : '#f5f5f5',
              borderBottom: '2px solid #e0e0e0'
            }}
          >
            <h4
              style={{
                marginTop: 0,
                marginBottom: '8px',
                color: selected ? '#e65100' : '#666'
              }}
            >
              Selection Status: {selected ? 'ACTIVE' : 'INACTIVE'}
            </h4>
            {selected ? (
              <div style={{fontSize: '12px', color: '#333'}}>
                <p style={{margin: '4px 0'}}>
                  <b>Layer:</b> {selected.layer?.id || 'N/A'}
                </p>
                <p style={{margin: '4px 0'}}>
                  <b>Object Index:</b> {selected.index ?? 'N/A'}
                </p>
                <p style={{margin: '4px 0'}}>
                  <b>Coordinates:</b>{' '}
                  {selected.coordinate ? `[${selected.coordinate.join(', ')}]` : 'N/A'}
                </p>
                <p style={{margin: '8px 0', fontStyle: 'italic', color: '#666'}}>
                  The selected object is now highlighted on the map using{' '}
                  <code>highlightedObjectIndex</code>
                </p>
              </div>
            ) : (
              <div style={{fontSize: '12px', color: '#666'}}>
                <p style={{margin: '4px 0'}}>
                  Click on any pickable object on the map to select it.
                </p>
                <p style={{margin: '4px 0', fontStyle: 'italic'}}>
                  <b>Demo:</b> Try enabling "TextLayer" and clicking on a text marker.
                </p>
              </div>
            )}
          </div>
          <div style={{textAlign: 'center', padding: '5px 0 5px'}}>
            <button onClick={this._onPickObjects}>
              <b>Pick Objects</b>
            </button>
            <button
              onClick={() =>
                this.setState({enableDepthPickOnClick: !this.state.enableDepthPickOnClick})
              }
            >
              <b>Multi Depth Pick ({this.state.enableDepthPickOnClick ? 'ON' : 'OFF'})</b>
            </button>
            <button onClick={() => this.setState({shakeCamera: !this.state.shakeCamera})}>
              <b>Shake Camera ({this.state.shakeCamera ? 'ON' : 'OFF'})</b>
            </button>
            <button onClick={this._onClearSelection}>
              <b>Clear Selection</b>
            </button>
          </div>
          <LayerControls
            title="Common Settings"
            settings={settings}
            onChange={this._onUpdateContainerSettings}
          />
          <LayerSelector
            activeExamples={activeExamples}
            examples={LAYER_CATEGORIES}
            onToggleLayer={this._onToggleLayer}
            onUpdateLayer={this._onUpdateLayerSettings}
          />
        </div>
      </div>
    );
  }
}

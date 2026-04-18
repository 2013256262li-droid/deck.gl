// deck.gl
// SPDX-License-Identifier: MIT
// Copyright (c) vis.gl contributors

import React, {useState, useEffect, useMemo, useCallback, useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {Map} from 'react-map-gl/maplibre';
import {DeckGL} from '@deck.gl/react';
import {ScatterplotLayer} from '@deck.gl/layers';
import {WebMercatorViewport} from '@deck.gl/core';

import type {Color, MapViewState, Widget, Viewport} from '@deck.gl/core';
import type {Device, DeviceProps} from '@luma.gl/core';

const SF_BOUNDING_BOX = [-122.6, 37.6, -122.2, 37.9];

function pointGrid(pointCount: number, bbox: number[]): number[][] {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const width = maxLng - minLng;
  const height = maxLat - minLat;
  
  const gridSize = Math.ceil(Math.sqrt(pointCount));
  const points: number[][] = [];
  
  for (let i = 0; i < pointCount; i++) {
    const x = Math.random();
    const y = Math.random();
    points.push([minLng + x * width, minLat + y * height]);
  }
  
  return points;
}

function generateColoredPoints(pointCount: number, bbox: number[]): {position: number[]; color: number[]; value: number}[] {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const width = maxLng - minLng;
  const height = maxLat - minLat;
  
  const points: {position: number[]; color: number[]; value: number}[] = [];
  
  for (let i = 0; i < pointCount; i++) {
    const x = Math.random();
    const y = Math.random();
    const hue = (x + y) / 2;
    points.push({
      position: [minLng + x * width, minLat + y * height],
      color: [
        Math.floor(hue * 255),
        Math.floor((1 - hue) * 255),
        128,
        200
      ],
      value: Math.random() * 10 + 1
    });
  }
  
  return points;
}

function isPointInViewport(
  point: number[],
  viewport: Viewport,
  padding: number = 0
): boolean {
  const [x, y] = viewport.project(point);
  const {width, height} = viewport;
  return (
    x >= -padding &&
    x <= width + padding &&
    y >= -padding &&
    y <= height + padding
  );
}

function downsamplePoints(
  points: {position: number[]; color: number[]; value: number}[],
  factor: number
): {position: number[]; color: number[]; value: number}[] {
  if (factor <= 1) return points;
  
  const result: {position: number[]; color: number[]; value: number}[] = [];
  for (let i = 0; i < points.length; i += factor) {
    result.push(points[i]);
  }
  return result;
}

function getDownsampleFactor(zoom: number): number {
  if (zoom >= 14) return 1;
  if (zoom >= 12) return 2;
  if (zoom >= 10) return 4;
  if (zoom >= 8) return 8;
  if (zoom >= 6) return 16;
  return 32;
}

interface Metrics {
  fps: number;
  cpuTimePerFrame: number;
  gpuTimePerFrame: number;
  gpuMemory: number;
  layerCount: number;
  renderedPointCount: number;
  totalPointCount: number;
  filteredCount: number;
  downsampledCount: number;
}

interface PerformanceHistory {
  timestamp: number;
  fps: number;
  cpuTime: number;
  gpuTime: number;
  renderedPoints: number;
}

const INITIAL_VIEW_STATE: MapViewState = {
  longitude: -122.4,
  latitude: 37.75,
  zoom: 11,
  maxZoom: 18,
  pitch: 0,
  bearing: 0
};

const DATA_SIZE_OPTIONS = [
  {label: '100K', value: 100000},
  {label: '1M', value: 1000000},
  {label: '5M', value: 5000000},
  {label: '10M', value: 10000000}
];

function RenderMetricsPanel({
  metrics, history, performanceMode, viewportFiltering, downsampling, currentZoom}: {
  metrics: Metrics | null;
  history: PerformanceHistory[];
  performanceMode: boolean;
  viewportFiltering: boolean;
  downsampling: boolean;
  currentZoom: number;
}) {
  if (!metrics) {
    return null;
  }

  const avgFps = history.length > 0 
    ? history.reduce((sum, h) => sum + h.fps, 0) / history.length 
    : 0;
  const avgCpu = history.length > 0 
    ? history.reduce((sum, h) => sum + h.cpuTime, 0) / history.length 
    : 0;
  const avgGpu = history.length > 0 
    ? history.reduce((sum, h) => sum + h.gpuTime, 0) / history.length 
    : 0;

  const kB = 1024;
  const MB = 1024 * 1024;
  const GB = 1024 * 1024 * 1024;

  function formatMemory(mem: number): string {
    if (mem < kB) return `${mem} bytes`;
    if (mem < MB) return `${(mem / kB).toFixed(2)} kB`;
    if (mem < GB) return `${(mem / MB).toFixed(2)} MB`;
    return `${(mem / GB).toFixed(2)} GB`;
  }

  function formatNumber(n: number): string {
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
    return n.toString();
  }

  return (
    <div style={{
      position: 'absolute',
      top: '10px',
      left: '10px',
      zIndex: 1000,
      backgroundColor: 'rgba(0, 0, 0, 0.85)',
      color: 'white',
      padding: '15px',
      borderRadius: '8px',
      fontFamily: 'monospace',
      fontSize: '12px',
      minWidth: '280px'
    }}>
      <div style={{fontSize: '14px', fontWeight: 'bold', marginBottom: '10px', borderBottom: '1px solid #444', paddingBottom: '5px'}}>
        性能统计面板
      </div>
      
      <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px', marginBottom: '10px'}}>
        <div style={{color: '#888'}}>当前 FPS:</div>
        <div style={{color: metrics.fps >= 50 ? '#4ade80' : metrics.fps >= 30 ? '#facc15' : '#ef4444', fontWeight: 'bold'}}>
          {Math.round(metrics.fps)}
        </div>
        
        <div style={{color: '#888'}}>平均 FPS:</div>
        <div style={{color: avgFps >= 50 ? '#4ade80' : avgFps >= 30 ? '#facc15' : '#ef4444', fontWeight: 'bold'}}>
          {Math.round(avgFps)}
        </div>
        
        <div style={{color: '#888'}}>GPU 帧时间:</div>
        <div>{metrics.gpuTimePerFrame.toFixed(2)} ms</div>
        
        <div style={{color: '#888'}}>平均 GPU:</div>
        <div>{avgGpu.toFixed(2)} ms</div>
        
        <div style={{color: '#888'}}>CPU 帧时间:</div>
        <div>{metrics.cpuTimePerFrame.toFixed(2)} ms</div>
        
        <div style={{color: '#888'}}>平均 CPU:</div>
        <div>{avgCpu.toFixed(2)} ms</div>
        
        <div style={{color: '#888'}}>GPU 内存:</div>
        <div>{formatMemory(metrics.gpuMemory)}</div>
      </div>
      
      <div style={{borderTop: '1px solid #444', paddingTop: '10px', marginBottom: '10px'}}>
        <div style={{fontWeight: 'bold', marginBottom: '5px'}}>数据统计</div>
        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px'}}>
          <div style={{color: '#888'}}>总数据点:</div>
          <div style={{color: '#60a5fa'}}>{formatNumber(metrics.totalPointCount)}</div>
          
          <div style={{color: '#888'}}>视口内点:</div>
          <div style={{color: '#34d399'}}>{formatNumber(metrics.renderedPointCount)}</div>
          
          <div style={{color: '#888'}}>过滤掉的点:</div>
          <div style={{color: '#f87171'}}>{formatNumber(metrics.filteredCount)}</div>
          
          {downsampling && (
            <>
              <div style={{color: '#888'}}>降采样后点:</div>
              <div style={{color: '#fbbf24'}}>{formatNumber(metrics.downsampledCount)}</div>
            </>
          )}
        </div>
      </div>
      
      <div style={{borderTop: '1px solid #444', paddingTop: '10px'}}>
        <div style={{fontWeight: 'bold', marginBottom: '5px'}}>性能模式状态</div>
        <div style={{display: 'flex', flexDirection: 'column', gap: '3px'}}>
          <div style={{display: 'flex', justifyContent: 'space-between'}}>
            <span>性能模式:</span>
            <span style={{color: performanceMode ? '#4ade80' : '#f87171'}}>
              {performanceMode ? '开启' : '关闭'}
            </span>
          </div>
          <div style={{display: 'flex', justifyContent: 'space-between'}}>
            <span>视口过滤:</span>
            <span style={{color: viewportFiltering ? '#4ade80' : '#888'}}>
              {viewportFiltering ? '开启' : '关闭'}
            </span>
          </div>
          <div style={{display: 'flex', justifyContent: 'space-between'}}>
            <span>动态降采样:</span>
            <span style={{color: downsampling ? '#4ade80' : '#888'}}>
              {downsampling ? '开启' : '关闭'}
            </span>
          </div>
          <div style={{display: 'flex', justifyContent: 'space-between'}}>
            <span>当前缩放级别:</span>
            <span style={{color: '#60a5fa'}}>{currentZoom.toFixed(1)}</span>
          </div>
          {downsampling && (
            <div style={{display: 'flex', justifyContent: 'space-between'}}>
              <span>降采样因子:</span>
              <span style={{color: '#fbbf24'}}>1/{getDownsampleFactor(currentZoom)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ControlPanel({
  dataSize,
  setDataSize,
  performanceMode,
  setPerformanceMode,
  viewportFiltering,
  setViewportFiltering,
  downsampling,
  setDownsampling,
  clearHistory
}: {
  dataSize: number;
  setDataSize: (size: number) => void;
  performanceMode: boolean;
  setPerformanceMode: (v: boolean) => void;
  viewportFiltering: boolean;
  setViewportFiltering: (v: boolean) => void;
  downsampling: boolean;
  setDownsampling: (v: boolean) => void;
  clearHistory: () => void;
}) {
  return (
    <div style={{
      position: 'absolute',
      top: '10px',
      right: '10px',
      zIndex: 1000,
      backgroundColor: 'rgba(0, 0, 0, 0.85)',
      color: 'white',
      padding: '15px',
      borderRadius: '8px',
      fontFamily: 'sans-serif',
      fontSize: '13px',
      minWidth: '220px'
    }}>
      <div style={{fontSize: '14px', fontWeight: 'bold', marginBottom: '10px', borderBottom: '1px solid #444', paddingBottom: '5px'}}>
        控制面板
      </div>
      
      <div style={{marginBottom: '15px'}}>
        <div style={{marginBottom: '8px', fontWeight: 'bold'}}>数据规模</div>
        <div style={{display: 'flex', gap: '5px', flexWrap: 'wrap'}}>
          {DATA_SIZE_OPTIONS.map(option => (
            <button
              key={option.value}
              onClick={() => setDataSize(option.value)}
              style={{
                padding: '6px 12px',
                borderRadius: '4px',
                border: 'none',
                cursor: 'pointer',
                backgroundColor: dataSize === option.value ? '#3b82f6' : '#374151',
                color: 'white',
                fontWeight: dataSize === option.value ? 'bold' : 'normal'
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      
      <div style={{marginBottom: '10px'}}>
        <label style={{display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer'}}>
          <input
            type="checkbox"
            checked={performanceMode}
            onChange={e => setPerformanceMode(e.target.checked)}
            style={{width: '16px', height: '16px'}}
          />
          <span>启用性能模式</span>
        </label>
      </div>
      
      {performanceMode && (
        <div style={{marginLeft: '24px', marginBottom: '10px'}}>
          <label style={{display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginBottom: '5px'}}>
            <input
              type="checkbox"
              checked={viewportFiltering}
              onChange={e => setViewportFiltering(e.target.checked)}
              style={{width: '14px', height: '14px'}}
            />
            <span>视口内数据过滤</span>
          </label>
          <label style={{display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer'}}>
            <input
              type="checkbox"
              checked={downsampling}
              onChange={e => setDownsampling(e.target.checked)}
              style={{width: '14px', height: '14px'}}
            />
            <span>动态降采样 (基于缩放级别)</span>
          </label>
        </div>
      )}
      
      <button
        onClick={clearHistory}
        style={{
          width: '100%',
          padding: '8px',
          borderRadius: '4px',
          border: 'none',
          cursor: 'pointer',
          backgroundColor: '#ef4444',
          color: 'white',
          fontWeight: 'bold'
        }}
      >
        重置统计历史
      </button>
    </div>
  );
}

function PerformanceComparisonChart({history}: {history: PerformanceHistory[]}) {
  if (history.length < 2) {
    return null;
  }

  const recentHistory = history.slice(-60);
  
  return (
    <div style={{
      position: 'absolute',
      bottom: '10px',
      left: '10px',
      zIndex: 1000,
      backgroundColor: 'rgba(0, 0, 0, 0.85)',
      color: 'white',
      padding: '10px',
      borderRadius: '8px',
      fontFamily: 'monospace',
      fontSize: '11px'
    }}>
      <div style={{fontWeight: 'bold', marginBottom: '5px'}}>FPS 历史 (最近60帧)</div>
      <div style={{
        display: 'flex',
        alignItems: 'flex-end',
        height: '60px',
        gap: '1px',
        backgroundColor: '#1f2937',
        padding: '2px'
      }}>
        {recentHistory.map((h, i) => {
          const fpsRatio = Math.min(h.fps / 60, 1);
          const height = Math.max(fpsRatio * 60, 2);
          const color = h.fps >= 50 ? '#4ade80' : h.fps >= 30 ? '#facc15' : '#ef4444';
          return (
            <div
              key={i}
              style={{
                width: '3px',
                height: `${height}px`,
                backgroundColor: color
              }}
            />
          );
        })}
      </div>
      <div style={{display: 'flex', justifyContent: 'space-between', marginTop: '5px', fontSize: '10px'}}>
        <span>最低: {Math.min(...recentHistory.map(h => h.fps)).toFixed(0)}</span>
        <span>最高: {Math.max(...recentHistory.map(h => h.fps)).toFixed(0)}</span>
      </div>
    </div>
  );
}

export default function App({
  device,
  deviceProps,
  mapStyle = 'https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json',
  widgets
}: {
  device?: Device;
  deviceProps?: DeviceProps;
  mapStyle?: string;
  widgets?: Widget[];
}) {
  const [dataSize, setDataSize] = useState(1000000);
  const [performanceMode, setPerformanceMode] = useState(false);
  const [viewportFiltering, setViewportFiltering] = useState(true);
  const [downsampling, setDownsampling] = useState(true);
  const [viewState, setViewState] = useState<MapViewState>(INITIAL_VIEW_STATE);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [history, setHistory] = useState<PerformanceHistory[]>([]);
  const [renderedPointCount, setRenderedPointCount] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [downsampledCount, setDownsampledCount] = useState(0);
  
  const deckRef = useRef<any>(null);
  const lastUpdateRef = useRef<number>(0);

  const allData = useMemo(() => {
    return generateColoredPoints(dataSize, SF_BOUNDING_BOX);
  }, [dataSize]);

  const downsampleFactor = useMemo(() => {
    if (!performanceMode || !downsampling) return 1;
    return getDownsampleFactor(viewState.zoom || 11);
  }, [performanceMode, downsampling, viewState.zoom]);

  const processedData = useMemo(() => {
    let data = allData;
    let filtered = 0;
    let downsampled = 0;

    if (performanceMode && viewportFiltering && deckRef.current) {
      const deck = deckRef.current.deck;
      if (deck && deck.viewManager) {
        const viewport = deck.viewManager.getViewState();
        if (viewport) {
          const webMercatorViewport = new WebMercatorViewport(viewport);
          const padding = 100;
          const filteredData = data.filter(p => 
            isPointInViewport(p.position, webMercatorViewport, padding)
          );
          filtered = data.length - filteredData.length;
          data = filteredData;
        }
      }
    }

    if (performanceMode && downsampling && downsampleFactor > 1) {
      const beforeCount = data.length;
      data = downsamplePoints(data, downsampleFactor);
      downsampled = beforeCount - data.length;
    }

    setFilteredCount(filtered);
    setDownsampledCount(downsampled);
    setRenderedPointCount(data.length);

    return data;
  }, [allData, performanceMode, viewportFiltering, downsampling, downsampleFactor, viewState]);

  const layers = useMemo(() => {
    return [
      new ScatterplotLayer({
        id: 'scatter-plot',
        data: processedData,
        radiusScale: 30,
        radiusMinPixels: 0.5,
        radiusMaxPixels: 10,
        getPosition: d => d.position,
        getFillColor: d => d.color,
        getRadius: d => d.value,
        pickable: false,
        updateTriggers: {
          getFillColor: [performanceMode, viewportFiltering, downsampling]
        }
      })
    ];
  }, [processedData, performanceMode, viewportFiltering, downsampling]);

  const handleMetrics = useCallback((newMetrics: any) => {
    const now = Date.now();
    
    const enhancedMetrics: Metrics = {
      fps: newMetrics.fps,
      cpuTimePerFrame: newMetrics.cpuTimePerFrame,
      gpuTimePerFrame: newMetrics.gpuTimePerFrame,
      gpuMemory: newMetrics.gpuMemory,
      layerCount: layers.length,
      renderedPointCount,
      totalPointCount: allData.length,
      filteredCount,
      downsampledCount
    };
    
    setMetrics(enhancedMetrics);
    
    if (now - lastUpdateRef.current > 100) {
      setHistory(prev => {
        const newHistory = [...prev, {
          timestamp: now,
          fps: newMetrics.fps,
          cpuTime: newMetrics.cpuTimePerFrame,
          gpuTime: newMetrics.gpuTimePerFrame,
          renderedPoints: renderedPointCount
        }];
        
        return newHistory.slice(-120);
      });
      lastUpdateRef.current = now;
    }
  }, [layers.length, renderedPointCount, allData.length, filteredCount, downsampledCount]);

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  const handleDataSizeChange = useCallback((size: number) => {
    setDataSize(size);
    setHistory([]);
  }, []);

  return (
    <div style={{width: '100%', height: '100%', position: 'relative'}}>
      <DeckGL
        ref={deckRef}
        device={device}
        deviceProps={deviceProps}
        layers={layers}
        viewState={viewState}
        onViewStateChange={({viewState: vs}) => setViewState(vs as MapViewState)}
        controller={true}
        widgets={widgets}
        _onMetrics={handleMetrics}
        debug={true}
      >
        <Map reuseMaps mapStyle={mapStyle} />
      </DeckGL>
      
      <RenderMetricsPanel
        metrics={metrics}
        history={history}
        performanceMode={performanceMode}
        viewportFiltering={viewportFiltering}
        downsampling={downsampling}
        currentZoom={viewState.zoom || 11}
      />
      
      <ControlPanel
        dataSize={dataSize}
        setDataSize={handleDataSizeChange}
        performanceMode={performanceMode}
        setPerformanceMode={setPerformanceMode}
        viewportFiltering={viewportFiltering}
        setViewportFiltering={setViewportFiltering}
        downsampling={downsampling}
        setDownsampling={setDownsampling}
        clearHistory={clearHistory}
      />
      
      <PerformanceComparisonChart history={history} />
      
      {performanceMode && (
        <div style={{
          position: 'absolute',
          bottom: '10px',
          right: '10px',
          zIndex: 1000,
          backgroundColor: 'rgba(239, 68, 68, 0.9)',
          color: 'white',
          padding: '8px 12px',
          borderRadius: '4px',
          fontFamily: 'sans-serif',
          fontSize: '12px',
          fontWeight: 'bold'
        }}>
          性能模式已启用 - 尝试缩放地图查看效果
        </div>
      )}
    </div>
  );
}

export function renderToDOM(container: HTMLDivElement, device?: Device, deviceProps?: DeviceProps) {
  createRoot(container).render(<App device={device} deviceProps={deviceProps} />);
}

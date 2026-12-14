import { DOCUMENT, REQUEST_CONTEXT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { afterEach, describe, expect, it } from 'vitest';
import { demoStore } from '../demos/template-demo-data';
import { SeoService } from './seo.service';
import { StoreStateService } from './store-state.service';
import { TemplateDemo } from './template-demo';

describe('store social image metadata', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('prefers the configured home image, preserves product images and falls back after removal', () => {
    const document = globalThis.document.implementation.createHTMLDocument();
    TestBed.configureTestingModule({ providers: [
      { provide: DOCUMENT, useValue: document },
      { provide: REQUEST_CONTEXT, useValue: { origin: 'https://store.example.test' } },
      { provide: TemplateDemo, useValue: { active: false } },
      Meta,
      Title,
    ] });
    const state = TestBed.inject(StoreStateService);
    const seo = TestBed.inject(SeoService);
    const image = 'https://media.example.test/social.webp';
    const product = 'https://media.example.test/product.webp';
    const fallback = 'https://media.example.test/cover.webp';
    const store = { ...demoStore('classic'), heroImageUrl: fallback, seoImageUrl: image };
    const metadata = (selector: string) => document.head.querySelector<HTMLMetaElement>(selector)?.content;

    state.store.set(store);
    seo.set({ title: store.displayName, path: '/', image: fallback });
    expect(metadata('meta[property="og:image"]')).toBe(image);
    expect(metadata('meta[name="twitter:image"]')).toBe(image);

    seo.set({ title: 'Producto', type: 'product', path: '/producto/prueba', image: product });
    expect(metadata('meta[property="og:image"]')).toBe(product);

    state.store.set({ ...store, seoImageUrl: null });
    seo.set({ title: store.displayName, path: '/' });
    expect(metadata('meta[property="og:image"]')).toBe(fallback);
  });
});

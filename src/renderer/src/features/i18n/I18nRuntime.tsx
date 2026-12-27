import appCopy from '../partner-branding/app-copy.json'
import { brandAppText, useAppName } from '../partner-branding/partner-identity'
import { steamTranslations } from './steam-translations'
import { useLayoutEffect, useRef } from 'react'
import { isLegacyRuntimeLanguage, useLanguageStore } from './i18n'
import { translateRuntimeFragment } from './ui-translations-extra'
import { translateRuntimeFinal } from './ui-translations-final'
import { translateRuntimePortuguese } from './ui-translations-portuguese'
import { translateRuntimeSpanish } from './ui-translations-spanish'
import { translateRuntimeHindi } from './ui-translations-hindi'
import { translateRuntimeSea } from './ui-translations-sea'
import { translateRuntimeText } from './ui-translations'
import { translateRuntimeJapanese } from './ui-translations-japanese'
import { translateRuntimeSettings } from './ui-translations-settings'

// Explicit Steam translations and the legacy DOM translator share these strings.
// Recognize every language so the observer cannot restore an older language.
const steamTextKeys = new Map<string, keyof typeof steamTranslations.en>(
  Object.values(steamTranslations).flatMap((catalog) =>
    Object.entries(catalog).map(([key, value]) => [value, key as keyof typeof steamTranslations.en])
  )
)

const translatableAttributes = [
  'aria-label',
  'aria-valuetext',
  'title',
  'placeholder',
  'alt'
] as const

type TranslatableAttribute = (typeof translatableAttributes)[number]

const shouldSkipElement = (element: Element | null): boolean =>
  Boolean(element?.closest('[data-i18n-skip], script, style, code, pre'))

export function I18nRuntime(): null {
  const language = useLanguageStore((state) => state.language)
  const appName = useAppName()
  const textSources = useRef(new WeakMap<Text, string>())
  const attributeSources = useRef(new WeakMap<Element, Map<TranslatableAttribute, string>>())

  useLayoutEffect(() => {
    const applyingText = new WeakSet<Text>()
    const applyingAttributes = new WeakMap<Element, Set<TranslatableAttribute>>()
    const translateKnown = (source: string): string => {
      const steamKey = steamTextKeys.get(source)
      if (steamKey) return steamTranslations[language][steamKey]
      if (language === 'ja') {
        const translated = translateRuntimeJapanese(source)
        return translated !== source ? translated : translateRuntimeSettings(language, source)
      }
      if (language === 'th' || language === 'id') {
        const translated = translateRuntimeSea(language, source)
        return translated !== source ? translated : translateRuntimeSettings(language, source)
      }
      if (language === 'pt') {
        const translated = translateRuntimePortuguese(language, source)
        return translated !== source ? translated : translateRuntimeSettings(language, source)
      }
      if (language === 'es') {
        const translated = translateRuntimeSpanish(language, source)
        return translated !== source ? translated : translateRuntimeSettings(language, source)
      }
      if (language === 'hi') {
        const translated = translateRuntimeHindi(language, source)
        return translated !== source ? translated : translateRuntimeSettings(language, source)
      }
      if (!isLegacyRuntimeLanguage(language)) return translateRuntimeSettings(language, source)

      const primary = translateRuntimeText(language, source)
      if (primary !== source) return primary
      const fragment = translateRuntimeFragment(language, source)
      if (fragment !== source) return fragment
      const final = translateRuntimeFinal(language, source)
      return final !== source ? final : translateRuntimeSettings(language, source)
    }
    const translateLegacy = (source: string): string => {
      const direct = translateKnown(source)
      if (direct !== source) return direct
      const match = source.match(/^(\s*)([\s\S]*?)(\s*)$/)
      if (!match) return source
      const [, leading, body, trailing] = match
      const normalized = body.replace(/\s+/g, ' ')
      if (normalized === body) return source
      const translated = translateKnown(normalized)
      return translated === normalized ? source : `${leading}${translated}${trailing}`
    }

    const translate = (source: string): string => {
      const translated = translateLegacy(source)
      const knownCopy = appCopy.includes(source.trim().replace(/\s+/g, ' '))
      return knownCopy ? brandAppText(translated, appName) : translated
    }

    const markAttribute = (element: Element, attribute: TranslatableAttribute): void => {
      const marked = applyingAttributes.get(element) ?? new Set<TranslatableAttribute>()
      marked.add(attribute)
      applyingAttributes.set(element, marked)
    }

    const consumeMarkedAttribute = (
      element: Element,
      attribute: TranslatableAttribute
    ): boolean => {
      const marked = applyingAttributes.get(element)
      if (!marked?.has(attribute)) return false
      marked.delete(attribute)
      if (marked.size === 0) applyingAttributes.delete(element)
      return true
    }

    const translateTextNode = (node: Text, refreshSource = false): void => {
      if (shouldSkipElement(node.parentElement)) return
      const current = node.nodeValue ?? ''
      if (refreshSource || !textSources.current.has(node)) textSources.current.set(node, current)
      const source = textSources.current.get(node) ?? current
      const translated = translate(source)
      if (translated === current) return
      applyingText.add(node)
      node.nodeValue = translated
    }

    const translateAttribute = (
      element: Element,
      attribute: TranslatableAttribute,
      refreshSource = false
    ): void => {
      if (shouldSkipElement(element)) return
      const current = element.getAttribute(attribute)
      if (current === null) return
      let sources = attributeSources.current.get(element)
      if (!sources) {
        sources = new Map<TranslatableAttribute, string>()
        attributeSources.current.set(element, sources)
      }
      if (refreshSource || !sources.has(attribute)) sources.set(attribute, current)
      const source = sources.get(attribute) ?? current
      const translated = translate(source)
      if (translated === current) return
      markAttribute(element, attribute)
      element.setAttribute(attribute, translated)
    }

    const translateElement = (element: Element): void => {
      for (const attribute of translatableAttributes) translateAttribute(element, attribute)
    }

    const translateTree = (root: Node): void => {
      if (root instanceof Text) {
        translateTextNode(root)
        return
      }
      if (!(
        root instanceof Element ||
        root instanceof DocumentFragment ||
        root instanceof Document
      )) {
        return
      }
      if (root instanceof Element) translateElement(root)
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
      let current = walker.nextNode()
      while (current) {
        if (current instanceof Text) translateTextNode(current)
        else if (current instanceof Element) translateElement(current)
        current = walker.nextNode()
      }
    }

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
          const node = mutation.target
          if (!(node instanceof Text)) continue
          if (applyingText.has(node)) {
            applyingText.delete(node)
            continue
          }
          translateTextNode(node, true)
          continue
        }

        if (mutation.type === 'attributes') {
          const element = mutation.target
          const attribute = mutation.attributeName as TranslatableAttribute | null
          if (!(element instanceof Element) || !attribute) continue
          if (!translatableAttributes.includes(attribute)) continue
          if (consumeMarkedAttribute(element, attribute)) continue
          translateAttribute(element, attribute, true)
          continue
        }

        for (const node of mutation.addedNodes) translateTree(node)
      }
    })

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...translatableAttributes]
    })
    translateTree(document.body)

    return () => observer.disconnect()
  }, [language, appName])

  return null
}

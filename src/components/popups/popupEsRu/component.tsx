import React from "react";
import "./popupEsRu.css";
import { PopupEsRuProps, PopupEsRuState } from "./interface";
import { ConfigService } from "../../../assets/lib/kookit-extra-browser.min";
import { isElectron } from "react-device-detect";

declare var window: any;

const SETTINGS_KEY_ALWAYS = "esruMultitranAlways";
const SETTINGS_KEY_FALLBACK = "esruMultitranFallback";

class PopupEsRu extends React.Component<PopupEsRuProps, PopupEsRuState> {
  constructor(props: PopupEsRuProps) {
    super(props);
    const text = this.cleanText(props.originalText);
    const isMultiWord = text.split(/\s+/).length > 1;
    this.state = {
      results: [],
      onlineEntries: [],
      isLoading: !isMultiWord,
      isOnlineLoading: false,
      multitranAlways:
        ConfigService.getReaderConfig(SETTINGS_KEY_ALWAYS) === "yes",
      multitranFallback:
        ConfigService.getReaderConfig(SETTINGS_KEY_FALLBACK) === "yes",
      showSettings: false,
      showTranslate: isMultiWord,
      translated: "",
      translateDict: [],
      isTranslating: false,
    };
  }

  cleanText(raw: string) {
    return raw.replace(/(\r\n|\n|\r)/gm, " ").replace(/-\s*/gm, "").trim();
  }

  componentDidMount() {
    if (this.state.showTranslate) {
      this.handleTranslate();
    } else {
      this.handleSearch();
    }
  }

  componentDidUpdate(prevProps: PopupEsRuProps) {
    if (prevProps.originalText !== this.props.originalText) {
      const text = this.cleanText(this.props.originalText);
      const isMultiWord = text.split(/\s+/).length > 1;
      if (isMultiWord) {
        this.setState({ showTranslate: true, isLoading: false }, () =>
          this.handleTranslate()
        );
      } else {
        this.setState({ showTranslate: false });
        this.handleSearch();
      }
    }
  }

  async handleTranslate() {
    if (!isElectron) return;
    const { ipcRenderer } = window.require("electron");
    const text = this.cleanText(this.props.originalText);
    this.setState({ isTranslating: true, translated: "", translateDict: [] });
    const result = await ipcRenderer.invoke("esru-gtranslate", {
      text,
      sl: "es",
      tl: "ru",
    });
    this.setState({
      translated: result.translated || "",
      translateDict: result.dict || [],
      isTranslating: false,
    });
  }

  async handleSearch() {
    if (!isElectron) return;
    const { ipcRenderer } = window.require("electron");
    const text = this.cleanText(this.props.originalText);

    this.setState({
      isLoading: true,
      results: [],
      onlineEntries: [],
      isOnlineLoading: false,
    });

    const { results } = await ipcRenderer.invoke("esru-search", text);
    this.setState({ results, isLoading: false });

    const shouldFetchOnline =
      this.state.multitranAlways ||
      (results.length === 0 && this.state.multitranFallback);

    if (shouldFetchOnline) {
      this.setState({ isOnlineLoading: true });
      const { entries } = await ipcRenderer.invoke("esru-multitran", text);
      this.setState({ onlineEntries: entries, isOnlineLoading: false });
    }
  }

  async handleToggleFav(entry: any) {
    if (!isElectron) return;
    const { ipcRenderer } = window.require("electron");
    const newFav = !entry.isFav;
    await ipcRenderer.invoke("esru-toggle-fav", {
      id: entry.id,
      isFav: newFav,
    });
    this.setState({
      results: this.state.results.map((r) =>
        r.id === entry.id ? { ...r, isFav: newFav } : r
      ),
    });
  }

  handleToggleSetting(key: string) {
    if (key === "always") {
      const newVal = !this.state.multitranAlways;
      this.setState({
        multitranAlways: newVal,
        multitranFallback: newVal ? false : this.state.multitranFallback,
      });
      ConfigService.setReaderConfig(
        SETTINGS_KEY_ALWAYS,
        newVal ? "yes" : "no"
      );
      if (newVal) {
        ConfigService.setReaderConfig(SETTINGS_KEY_FALLBACK, "no");
      }
    } else {
      const newVal = !this.state.multitranFallback;
      this.setState({ multitranFallback: newVal });
      ConfigService.setReaderConfig(
        SETTINGS_KEY_FALLBACK,
        newVal ? "yes" : "no"
      );
    }
  }

  renderTranslateView() {
    const text = this.cleanText(this.props.originalText);
    const { translated, translateDict, isTranslating } = this.state;

    return (
      <div className="esru-container">
        <div className="esru-header">
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="esru-lang">ES → RU</span>
          </div>
          <div className="esru-header-actions">
            <button
              className="esru-btn"
              onClick={() => {
                this.setState({ showTranslate: false });
                this.handleSearch();
              }}
              title="Dictionary"
              style={{ fontSize: 12 }}
            >
              Dict
            </button>
          </div>
        </div>

        {/* Original text */}
        <div className="esru-original-text">{text}</div>

        {/* Translation */}
        {isTranslating ? (
          <div className="esru-loading">Translating...</div>
        ) : translated ? (
          <>
            <div className="esru-translated-text">{translated}</div>
            {translateDict.length > 0 && (
              <>
                <div className="esru-divider" />
                {translateDict.map((entry: any, i: number) => (
                  <div key={i} style={{ marginBottom: 8 }}>
                    {entry.pos && (
                      <div className="esru-online-category">{entry.pos}</div>
                    )}
                    <div className="esru-online-translations">
                      {entry.terms.slice(0, 6).join(", ")}
                    </div>
                  </div>
                ))}
              </>
            )}
          </>
        ) : (
          <div className="esru-empty">Translation failed</div>
        )}
      </div>
    );
  }

  renderDictView() {
    const {
      results,
      onlineEntries,
      isLoading,
      isOnlineLoading,
      showSettings,
    } = this.state;
    const text = this.cleanText(this.props.originalText);

    return (
      <div className="esru-container">
        <div className="esru-header">
          <div>
            <span className="esru-word">{text}</span>
            {results.length > 0 && (
              <span className="esru-lang">
                {results[0].lang === 1 ? "ES → RU" : "RU → ES"}
              </span>
            )}
          </div>
          <div className="esru-header-actions">
            <button
              className="esru-btn"
              onClick={() =>
                this.setState({ showTranslate: true }, () =>
                  this.handleTranslate()
                )
              }
              title="Google Translate"
              style={{ fontSize: 11 }}
            >
              GT
            </button>
            {results.length > 0 && (
              <button
                className={`esru-btn ${results[0].isFav ? "active" : ""}`}
                onClick={() => this.handleToggleFav(results[0])}
                title="Favorite"
              >
                {results[0].isFav ? "♥" : "♡"}
              </button>
            )}
            <button
              className={`esru-btn ${showSettings ? "active" : ""}`}
              onClick={() => this.setState({ showSettings: !showSettings })}
              title="Settings"
            >
              ⚙
            </button>
          </div>
        </div>

        {showSettings && (
          <div className="esru-settings">
            <div className="esru-settings-title">Online translations</div>
            <div className="esru-setting-row">
              <div>
                <div className="esru-setting-label">Always show Multitran</div>
                <div className="esru-setting-desc">
                  Show alongside offline results
                </div>
              </div>
              <button
                className={`esru-toggle ${this.state.multitranAlways ? "on" : ""}`}
                onClick={() => this.handleToggleSetting("always")}
              />
            </div>
            <div className="esru-setting-row">
              <div>
                <div className="esru-setting-label">Online fallback</div>
                <div className="esru-setting-desc">
                  Only when no offline results
                </div>
              </div>
              <button
                className={`esru-toggle ${this.state.multitranFallback ? "on" : ""}`}
                onClick={() => this.handleToggleSetting("fallback")}
                disabled={this.state.multitranAlways}
                style={{ opacity: this.state.multitranAlways ? 0.4 : 1 }}
              />
            </div>
          </div>
        )}

        {isLoading && <div className="esru-loading">Searching...</div>}

        {!isLoading && results.length > 0 && (
          <>
            <div className="esru-section-label">Offline</div>
            {results.slice(0, 10).map((entry: any) => (
              <div className="esru-result-item" key={entry.id}>
                <span className="esru-result-word">{entry.word}</span>
                <span className="esru-arrow">→</span>
                <span className="esru-result-translations">
                  {entry.translations}
                </span>
              </div>
            ))}
          </>
        )}

        {!isLoading &&
          results.length === 0 &&
          !isOnlineLoading &&
          onlineEntries.length === 0 && (
            <div className="esru-empty">No translations found</div>
          )}

        {isOnlineLoading && (
          <div className="esru-loading">Searching Multitran...</div>
        )}

        {onlineEntries.length > 0 && (
          <>
            {results.length > 0 && <div className="esru-divider" />}
            <div className="esru-section-label">Multitran.com</div>
            {onlineEntries.map((entry: any, i: number) => (
              <div key={i} style={{ marginBottom: 8 }}>
                {entry.category && (
                  <div className="esru-online-category">{entry.category}</div>
                )}
                <div className="esru-online-translations">
                  {entry.translations.join(", ")}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    );
  }

  render() {
    if (this.state.showTranslate) {
      return this.renderTranslateView();
    }
    return this.renderDictView();
  }
}

export default PopupEsRu;

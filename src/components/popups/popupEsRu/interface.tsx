import BookModel from "../../../models/Book";
export interface PopupEsRuProps {
  originalText: string;
  currentBook: BookModel;
  handleOpenMenu: (isOpenMenu: boolean) => void;
  handleMenuMode: (menu: string) => void;
  t: (title: string) => string;
}
export interface PopupEsRuState {
  results: any[];
  onlineEntries: any[];
  isLoading: boolean;
  isOnlineLoading: boolean;
  multitranAlways: boolean;
  multitranFallback: boolean;
  showSettings: boolean;
  showTranslate: boolean;
  translated: string;
  translateDict: any[];
  isTranslating: boolean;
}

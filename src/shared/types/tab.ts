export type ActiveTabState =
  | {
      status: "loading";
    }
  | {
      status: "available";
      tabId?: number;
      title: string;
      url: string;
      domain: string | null;
      isRestricted: boolean;
    }
  | {
      status: "unavailable";
      reason: string;
    };

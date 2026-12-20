import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app/App";

function mockChrome(options: {
  tab: { id: number; windowId?: number; title?: string; url?: string };
  captureDataUrl?: string;
}) {
  vi.stubGlobal("chrome", {
    tabs: {
      query: vi.fn().mockResolvedValue([
        {
          windowId: 1,
          ...options.tab,
        },
      ]),
      captureVisibleTab: vi
        .fn()
        .mockResolvedValue(
          options.captureDataUrl ?? "data:image/png;base64,ZmFrZQ==",
        ),
      onActivated: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onUpdated: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    scripting: {
      executeScript: vi.fn().mockResolvedValue([
        {
          result: {
            url: options.tab.url ?? "https://example.com/",
            title: options.tab.title ?? "Example Domain",
            viewport: { width: 1280, height: 720, devicePixelRatio: 1 },
            document: { width: 1280, height: 800 },
            scroll: { x: 0, y: 0 },
            elements: [
              {
                id: "n1",
                parentId: null,
                childIds: [],
                tagName: "h1",
                role: null,
                category: "heading",
                text: "Example Domain",
                accessibleName: null,
                rect: { x: 20, y: 20, width: 320, height: 40 },
                visible: true,
                styles: { display: "block", fontSize: "32px" },
                assets: [],
              },
            ],
            rootElementIds: ["n1"],
            warnings: [],
            truncated: false,
            iframeCount: 0,
            crossOriginIframeCount: 0,
            canvasCount: 0,
            formControlsExcluded: 0,
          },
        },
      ]),
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("App (all phases integrated)", () => {
  it("renders Werly header, navigation, active tab info, and enables capture for valid tabs", async () => {
    mockChrome({
      tab: {
        id: 1,
        title: "Example Domain",
        url: "https://example.com/",
      },
    });

    render(<App />);

    expect(screen.getByText("Werly")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Capture" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Example Domain")).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: /capture viewport/i }),
    ).toBeEnabled();
  });

  it("captures the active tab and shows the preview with Save to Library enabled", async () => {
    vi.stubGlobal(
      "Image",
      class MockImage {
        naturalWidth = 1280;
        naturalHeight = 720;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    mockChrome({
      tab: {
        id: 1,
        title: "Example Domain",
        url: "https://example.com/",
      },
    });

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /capture viewport/i }),
      ).toBeEnabled();
    });

    fireEvent.click(screen.getByRole("button", { name: /capture viewport/i }));

    await waitFor(() => {
      expect(screen.getByText("Snapshot preview")).toBeInTheDocument();
    });
    expect(screen.getByText("Complete")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /save to library/i }),
    ).toBeEnabled();
  });

  it("disables capture on restricted browser pages", async () => {
    mockChrome({
      tab: {
        id: 1,
        title: "Extensions",
        url: "chrome://extensions",
      },
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Restricted")).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: /capture viewport/i }),
    ).toBeDisabled();
  });

  it("switches cleanly between Library, Compare, Design, and Export views", async () => {
    mockChrome({
      tab: {
        id: 1,
        title: "Example Domain",
        url: "https://example.com/",
      },
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Example Domain")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Library" }));
    expect(screen.getByText("No snapshots saved yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(screen.getByText("Save at least two snapshots")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Design" }));
    expect(screen.getByText("No snapshots available")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(screen.getByText("No snapshot selected")).toBeInTheDocument();
  });
});

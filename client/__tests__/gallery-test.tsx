import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native";

import GalleryScreen from "@/app/(app)/index";
import { ApiError } from "@/api/client";
import { notifyPhotoDeleted } from "@/lib/photoEvents";
import { PickPhotoError, pickPhotos, type PickResult } from "@/lib/pickPhoto";
import type { Photo } from "@/lib/photos";
import { flat } from "@/test-utils/renderThemed";
import { useMyPhotos } from "@/lib/useMyPhotos";
import { USER_ID, makePhoto } from "@/test-utils/fakeSupabase";
import { mockRouter } from "@/test-utils/mockRouter";

const mockApi = {
  uploadPhoto: jest.fn(),
  deletePhoto: jest.fn(),
  deleteAccount: jest.fn(),
  getQuota: jest.fn(),
};

const quota = (over: Partial<Record<string, number | string>> = {}) => ({
  photos_stored: 3,
  photos_limit: 50,
  uploads_today: 2,
  uploads_limit: 10,
  resets_at: "2026-12-24T00:00:00Z",
  ...over,
});

jest.mock(
  "expo-router",
  () => require("@/test-utils/mockRouter").mockExpoRouter,
);
jest.mock("@/lib/api", () => ({ getApi: () => mockApi }));
jest.mock("@/lib/auth", () => ({
  useUserId: () => require("@/test-utils/fakeSupabase").USER_ID,
}));
jest.mock("@/lib/useMyPhotos", () => ({ useMyPhotos: jest.fn() }));
jest.mock("@/lib/pickPhoto", () => ({
  ...jest.requireActual("@/lib/pickPhoto"),
  pickPhotos: jest.fn(),
}));

const photos = [
  makePhoto({
    id: "cccccccc-0000-4000-8000-000000000001",
    status: "completed",
  }),
  makePhoto({
    id: "cccccccc-0000-4000-8000-000000000002",
    status: "processing",
  }),
];
const showPhotos = (list: Photo[], thumbnails: Record<string, string> = {}) =>
  jest.mocked(useMyPhotos).mockReturnValue({
    photos: list,
    thumbnails,
    loading: false,
    error: null,
    hasMore: false,
    loadMore: jest.fn(),
    refresh: jest.fn(),
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.getQuota.mockResolvedValue(quota());
  showPhotos(photos);
});

describe("tiles", () => {
  const tile = (
    id: string,
    status: Photo["status"],
    extra: Partial<Photo> = {},
  ) =>
    makePhoto({
      id: `dddddddd-0000-4000-8000-00000000000${id}`,
      status,
      ...extra,
    });
  const url = (p: Photo) => `https://signed.test/${p.id}`;

  it.each([
    ["queued", tile("1", "pending"), "Queued"],
    ["enhancing", tile("2", "processing"), "Enhancing…"],
    [
      "retrying (queued again)",
      tile("3", "pending", { retry_count: 1 }),
      "Retrying",
    ],
    [
      "retrying (enhancing again)",
      tile("4", "processing", { retry_count: 2 }),
      "Retrying",
    ],
    [
      "failed",
      tile("5", "failed", { failure_reason: "internal_error" }),
      "Failed",
    ],
  ])(
    "%s shows its badge and its thumbnail, dimmed or grey",
    async (_name, photo, badge) => {
      showPhotos([photo], { [photo.id]: url(photo) });
      await render(<GalleryScreen />);
      expect(screen.getByText(badge)).toBeOnTheScreen();
      expect(
        screen.getAllByText(/^(Queued|Enhancing…|Retrying|Failed)$/),
      ).toHaveLength(1);
      const image = screen.getByRole("button", { name: /^Photo from/ })
        .children[0];
      const filter =
        typeof image === "string" ? undefined : flat(image.props.style).filter;
      expect(filter).toMatch(
        photo.status === "failed" ? /grayscale/ : /brightness/,
      );
    },
  );

  it("an enhanced tile has no badge and no filter", async () => {
    const photo = tile("6", "completed");
    showPhotos([photo], { [photo.id]: url(photo) });
    await render(<GalleryScreen />);
    expect(
      screen.queryByText(/^(Queued|Enhancing…|Retrying|Failed|Enhanced)$/),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: /, Enhanced$/ }),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId("tile-shimmer")).toBeNull();
  });

  it("shimmers while a tile has no image URL yet, keeping its badge", async () => {
    showPhotos([tile("7", "processing")]);
    await render(<GalleryScreen />);
    expect(screen.getByTestId("tile-shimmer")).toBeOnTheScreen();
    expect(screen.getByText("Enhancing…")).toBeOnTheScreen();
  });

  it("a failed tile with no image URL is a grey well with its badge, not a shimmer", async () => {
    showPhotos([tile("8", "failed", { failure_reason: "internal_error" })]);
    await render(<GalleryScreen />);
    expect(screen.queryByTestId("tile-shimmer")).toBeNull();
    expect(screen.getByText("Failed")).toBeOnTheScreen();
    const image = screen.getByRole("button", { name: /^Photo from/ })
      .children[0];
    const filter =
      typeof image === "string" ? undefined : flat(image.props.style).filter;
    expect(filter).toMatch(/grayscale/);
  });
});

describe("day headings", () => {
  const at = (
    n: string,
    captured_at: string | null,
    created_at = new Date(2020, 4, 1, 12).toISOString(),
  ) =>
    makePhoto({
      id: `eeeeeeee-0000-4000-8000-00000000000${n}`,
      captured_at,
      created_at,
    });
  const headings = () => screen.getAllByTestId("day-heading");

  it("groups by capture date, else by the local upload day, newest first", async () => {
    const now = new Date();
    const yesterday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1,
      12,
    );
    showPhotos([
      at("1", null, now.toISOString()),
      at("2", null, yesterday.toISOString()),
      // Uploaded today, shot on 14 March 2020: listed under the day it was taken.
      at("3", "2020-03-14T23:30:00", now.toISOString()),
      // Uploaded 1 May 2020 (noon UTC), no capture date.
      at("4", null),
    ]);
    await render(<GalleryScreen />);
    const titles = ["Today", "Yesterday", "May 1, 2020", "March 14, 2020"];
    expect(headings()).toHaveLength(titles.length);
    titles.forEach((title, i) =>
      expect(within(headings()[i]).getByText(title)).toBeOnTheScreen(),
    );
  });

  it("counts the photos of a day under one heading", async () => {
    showPhotos([
      at("1", "2020-03-14T10:00:00"),
      at("2", "2020-03-14T08:00:00"),
      at("3", "2020-03-13T08:00:00"),
    ]);
    await render(<GalleryScreen />);
    expect(headings()).toHaveLength(2);
    expect(within(headings()[0]).getByText("2")).toBeOnTheScreen();
  });
});

it("opens a photo", async () => {
  await render(<GalleryScreen />);
  await fireEvent.press(screen.getByRole("button", { name: /, Enhanced$/ }));
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: "/photos/[id]",
    params: { id: photos[0].id },
  });
});

it("uploads a picked photo through the API and opens it", async () => {
  const file = new Blob(["x"], { type: "image/jpeg" });
  jest
    .mocked(pickPhotos)
    .mockResolvedValueOnce([{ photo: { file, name: "reef.jpg" } }]);
  mockApi.uploadPhoto.mockResolvedValueOnce({
    id: "new-id",
    status: "pending",
  });

  await render(<GalleryScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Upload" }));

  expect(mockApi.uploadPhoto).toHaveBeenCalledWith(file, "reef.jpg");
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: "/photos/[id]",
    params: { id: "new-id" },
  });
});

it("explains a rejected photo", async () => {
  jest
    .mocked(pickPhotos)
    .mockResolvedValueOnce([
      { error: new PickPhotoError("errors.pick.unsupportedFormat") },
    ]);
  await render(<GalleryScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Upload" }));
  expect(
    await screen.findByText("Only JPEG and PNG photos are supported."),
  ).toBeOnTheScreen();
  expect(mockApi.uploadPhoto).not.toHaveBeenCalled();
});

it("invites a first upload when empty, with the demo before/after and its own upload button", async () => {
  showPhotos([]);
  await render(<GalleryScreen />);
  expect(
    screen.getByText("Bring the colour back to your dive photos"),
  ).toBeOnTheScreen();
  expect(screen.getByTestId("before-after")).toBeOnTheScreen();
  // The empty state carries the only upload button (no second one in a dock or toolbar).
  expect(screen.getAllByRole("button", { name: /^Upload/ })).toHaveLength(1);

  const file = new Blob(["x"], { type: "image/jpeg" });
  jest
    .mocked(pickPhotos)
    .mockResolvedValueOnce([{ photo: { file, name: "first.jpg" } }]);
  mockApi.uploadPhoto.mockResolvedValueOnce({
    id: "new-id",
    status: "pending",
  });
  await fireEvent.press(
    screen.getByRole("button", { name: "Upload your first photo" }),
  );
  expect(mockApi.uploadPhoto).toHaveBeenCalledWith(file, "first.jpg");
});

describe("upload limits", () => {
  const uploadButton = () => screen.getByRole("button", { name: "Upload" });
  const pick = () => {
    const file = new Blob(["x"], { type: "image/jpeg" });
    jest
      .mocked(pickPhotos)
      .mockResolvedValueOnce([{ photo: { file, name: "reef.jpg" } }]);
  };

  afterEach(() => {
    jest.useRealTimers();
  });

  it("shows nothing below 80 % of either limit", async () => {
    mockApi.getQuota.mockResolvedValue(
      quota({ photos_stored: 39, uploads_today: 7 }),
    );
    await render(<GalleryScreen />);
    expect(await screen.findByRole("button", { name: "Upload" })).toBeEnabled();
    expect(screen.queryByText(/You have (stored|uploaded)/)).toBeNull();
  });

  it("warns from 80 % of the stored-photos limit", async () => {
    mockApi.getQuota.mockResolvedValue(quota({ photos_stored: 40 }));
    await render(<GalleryScreen />);
    expect(
      await screen.findByText("You have stored 40 of 50 photos."),
    ).toBeOnTheScreen();
    expect(uploadButton()).toBeEnabled();
  });

  it("warns from 80 % of the daily limit", async () => {
    mockApi.getQuota.mockResolvedValue(quota({ uploads_today: 8 }));
    await render(<GalleryScreen />);
    expect(
      await screen.findByText("You have uploaded 8 of 10 photos today."),
    ).toBeOnTheScreen();
  });

  it("is quiet when the usage route fails, and uploads still work", async () => {
    mockApi.getQuota.mockRejectedValue(new ApiError(502));
    pick();
    mockApi.uploadPhoto.mockResolvedValueOnce({
      id: "new-id",
      status: "pending",
    });
    await render(<GalleryScreen />);
    await act(async () => {});
    expect(screen.queryByText(/You have (stored|uploaded)/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    await fireEvent.press(uploadButton());
    expect(mockApi.uploadPhoto).toHaveBeenCalled();
  });

  it("explains a refused upload at the photo limit and disables Upload", async () => {
    pick();
    mockApi.uploadPhoto.mockRejectedValueOnce(
      new ApiError(429, "photo_limit_reached"),
    );
    // The usage read that follows the refusal agrees with it.
    mockApi.getQuota
      .mockResolvedValueOnce(quota())
      .mockResolvedValue(quota({ photos_stored: 50 }));
    await render(<GalleryScreen />);
    await fireEvent.press(uploadButton());
    expect(await screen.findByText("Photo limit reached")).toBeOnTheScreen();
    expect(
      screen.getByText("Delete a photo to upload another."),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(/Something went wrong|reached a limit/),
    ).toBeNull();
    expect(uploadButton()).toBeDisabled();
  });

  it("reopens Upload after a deletion lifts the photo limit", async () => {
    mockApi.getQuota.mockResolvedValue(quota({ photos_stored: 50 }));
    await render(<GalleryScreen />);
    expect(await screen.findByText("Photo limit reached")).toBeOnTheScreen();
    mockApi.getQuota.mockResolvedValue(quota({ photos_stored: 49 }));
    await act(async () => notifyPhotoDeleted("whatever"));
    expect(screen.queryByText("Photo limit reached")).toBeNull();
    expect(uploadButton()).toBeEnabled();
    // 49 of 50 is also close enough to warn.
    expect(
      screen.getByText("You have stored 49 of 50 photos."),
    ).toBeOnTheScreen();
  });

  it("explains a refused upload at the daily limit with the reopening time, until then", async () => {
    jest.useFakeTimers({
      now: new Date("2026-12-23T23:00:00Z"),
      doNotFake: ["nextTick"],
    });
    mockApi.getQuota.mockResolvedValue(quota({ uploads_today: 10 }));
    pick();
    // The usage says the limit is reached, so Upload is already disabled; a refusal that races
    // ahead of it carries the same code.
    mockApi.getQuota.mockResolvedValueOnce(quota());
    mockApi.uploadPhoto.mockRejectedValueOnce(
      new ApiError(429, "daily_upload_limit_reached", 3600),
    );
    await render(<GalleryScreen />);
    await act(async () => {});
    await fireEvent.press(uploadButton());
    expect(
      await screen.findByText("Daily upload limit reached"),
    ).toBeOnTheScreen();
    expect(screen.getByText(/Uploads reopen at/)).toBeOnTheScreen();
    expect(uploadButton()).toBeDisabled();

    // Midnight UTC passes; the counts reset.
    mockApi.getQuota.mockResolvedValue(quota({ uploads_today: 0 }));
    await act(async () => {
      jest.advanceTimersByTime(3600 * 1000 + 1);
    });
    expect(screen.queryByText("Daily upload limit reached")).toBeNull();
    expect(uploadButton()).toBeEnabled();
  });

  it("takes the reopening time of the daily limit from the usage as well", async () => {
    jest.useFakeTimers({
      now: new Date("2026-12-23T22:00:00Z"),
      doNotFake: ["nextTick"],
    });
    mockApi.getQuota.mockResolvedValue(quota({ uploads_today: 10 }));
    await render(<GalleryScreen />);
    expect(
      await screen.findByText("Daily upload limit reached"),
    ).toBeOnTheScreen();
    expect(uploadButton()).toBeDisabled();
  });
});

describe("bulk upload", () => {
  const photo = (n: number): PickResult => ({
    photo: {
      file: new Blob([`${n}`], { type: "image/jpeg" }),
      name: `reef-${n}.jpg`,
    },
  });
  const several = (count: number) =>
    Array.from({ length: count }, (_, i) => photo(i + 1));
  const upload = () =>
    fireEvent.press(screen.getByRole("button", { name: "Upload" }));
  // The press resolves once the whole batch has been sent; tests that hold a send open do not wait.
  const startUpload = () =>
    act(async () => {
      void upload();
    });
  const created = (n: number) => ({ id: `new-${n}`, status: "pending" });

  it("says that one photo or several can be uploaded", async () => {
    await render(<GalleryScreen />);
    expect(screen.getByText("One photo or several at once")).toBeOnTheScreen();
  });

  it("uploads every picked photo one after another and stays in the gallery", async () => {
    const results = several(3);
    jest.mocked(pickPhotos).mockResolvedValueOnce(results);
    let sending = 0;
    let overlapped = false;
    mockApi.uploadPhoto.mockImplementation(async () => {
      sending += 1;
      overlapped ||= sending > 1;
      await Promise.resolve();
      sending -= 1;
      return created(mockApi.uploadPhoto.mock.calls.length);
    });
    await render(<GalleryScreen />);
    await upload();
    await act(async () => {});

    expect(mockApi.uploadPhoto.mock.calls.map((call) => call[1])).toEqual([
      "reef-1.jpg",
      "reef-2.jpg",
      "reef-3.jpg",
    ]);
    expect(overlapped).toBe(false);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    // Each photo re-reads the gallery, and the usage.
    expect(
      jest.mocked(useMyPhotos).mock.results[0].value.refresh,
    ).toHaveBeenCalledTimes(3);
  });

  it("shows each photo as its own tile with a ring while it is sent, and its progress", async () => {
    jest.mocked(pickPhotos).mockResolvedValueOnce(several(3));
    const sends: ((value: unknown) => void)[] = [];
    mockApi.uploadPhoto.mockImplementation(
      () => new Promise((resolve) => sends.push(resolve)),
    );
    await render(<GalleryScreen />);
    await startUpload();

    expect(await screen.findByText("Uploading 1 of 3")).toBeOnTheScreen();
    expect(screen.getByLabelText("Uploading photo 1 of 3")).toBeOnTheScreen();
    expect(
      screen.getByLabelText("Photo 2 of 3, waiting to upload"),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText("Photo 3 of 3, waiting to upload"),
    ).toBeOnTheScreen();
    expect(screen.getAllByTestId("upload-ring")).toHaveLength(1);

    await act(async () => sends[0](created(1)));
    expect(await screen.findByText("Uploading 2 of 3")).toBeOnTheScreen();
    expect(screen.queryByLabelText("Uploading photo 1 of 3")).toBeNull();
    await act(async () => sends[1](created(2)));
    await act(async () => sends[2](created(3)));
    expect(screen.queryByText(/^Uploading \d of 3$/)).toBeNull();
    expect(screen.queryByTestId("upload-ring")).toBeNull();
  });

  it("stops at a limit and says how many photos were not uploaded", async () => {
    jest.mocked(pickPhotos).mockResolvedValueOnce(several(5));
    mockApi.uploadPhoto
      .mockResolvedValueOnce(created(1))
      .mockResolvedValueOnce(created(2))
      .mockRejectedValueOnce(
        new ApiError(429, "daily_upload_limit_reached", 3600),
      );
    mockApi.getQuota
      .mockResolvedValueOnce(quota())
      .mockResolvedValue(quota({ uploads_today: 10 }));
    await render(<GalleryScreen />);
    await upload();

    expect(
      await screen.findByText("Daily upload limit reached"),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/3 photos were not uploaded\. Uploads reopen/),
    ).toBeOnTheScreen();
    // The third was refused; the fourth and fifth were never sent.
    expect(mockApi.uploadPhoto).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
    expect(screen.queryByText(/Uploading \d of 5/)).toBeNull();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("counts a single refused photo at the photo limit", async () => {
    jest.mocked(pickPhotos).mockResolvedValueOnce(several(2));
    mockApi.uploadPhoto
      .mockResolvedValueOnce(created(1))
      .mockRejectedValueOnce(new ApiError(429, "photo_limit_reached"));
    mockApi.getQuota
      .mockResolvedValueOnce(quota())
      .mockResolvedValue(quota({ photos_stored: 50 }));
    await render(<GalleryScreen />);
    await upload();
    expect(await screen.findByText("Photo limit reached")).toBeOnTheScreen();
    expect(
      screen.getByText(/^1 photo was not uploaded\. Delete a photo/),
    ).toBeOnTheScreen();
  });

  it("does not let one invalid photo stop the others", async () => {
    const results: PickResult[] = [
      photo(1),
      { error: new PickPhotoError("errors.pick.unsupportedFormat") },
      photo(3),
    ];
    jest.mocked(pickPhotos).mockResolvedValueOnce(results);
    mockApi.uploadPhoto
      .mockResolvedValueOnce(created(1))
      .mockResolvedValueOnce(created(3));
    await render(<GalleryScreen />);
    await upload();

    expect(
      await screen.findByText("Only JPEG and PNG photos are supported."),
    ).toBeOnTheScreen();
    expect(mockApi.uploadPhoto.mock.calls.map((call) => call[1])).toEqual([
      "reef-1.jpg",
      "reef-3.jpg",
    ]);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("counts several refused photos instead of listing each reason", async () => {
    jest
      .mocked(pickPhotos)
      .mockResolvedValueOnce([
        { error: new PickPhotoError("errors.pick.unsupportedFormat") },
        photo(2),
        { error: new PickPhotoError("errors.pick.tooLarge") },
      ]);
    mockApi.uploadPhoto.mockResolvedValueOnce(created(2));
    await render(<GalleryScreen />);
    await upload();
    expect(
      await screen.findByText("2 photos were not uploaded."),
    ).toBeOnTheScreen();
  });

  it("keeps sending after a failed upload that is not a limit", async () => {
    jest.mocked(pickPhotos).mockResolvedValueOnce(several(3));
    mockApi.uploadPhoto
      .mockResolvedValueOnce(created(1))
      .mockRejectedValueOnce(new ApiError(502))
      .mockResolvedValueOnce(created(3));
    await render(<GalleryScreen />);
    await upload();
    expect(
      await screen.findByText(/could not complete that/),
    ).toBeOnTheScreen();
    expect(mockApi.uploadPhoto).toHaveBeenCalledTimes(3);
  });

  it("stops sending when the User cancels, after the photo being sent", async () => {
    jest.mocked(pickPhotos).mockResolvedValueOnce(several(4));
    const sends: ((value: unknown) => void)[] = [];
    mockApi.uploadPhoto.mockImplementation(
      () => new Promise((resolve) => sends.push(resolve)),
    );
    await render(<GalleryScreen />);
    await startUpload();
    await screen.findByText("Uploading 1 of 4");

    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => sends[0](created(1)));

    expect(mockApi.uploadPhoto).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Uploading \d of 4/)).toBeNull();
    expect(screen.queryByLabelText(/waiting to upload/)).toBeNull();
    // Cancelling is the User's choice: no limit banner, no error.
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Upload" })).toBeEnabled();
  });

  it("still opens the Photo screen after a single photo", async () => {
    jest.mocked(pickPhotos).mockResolvedValueOnce(several(1));
    mockApi.uploadPhoto.mockResolvedValueOnce(created(1));
    await render(<GalleryScreen />);
    await upload();
    await act(async () => {});
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: "/photos/[id]",
      params: { id: "new-1" },
    });
  });

  it("forgets the last batch's refused photos when the picker is opened again", async () => {
    jest
      .mocked(pickPhotos)
      .mockResolvedValueOnce([
        { error: new PickPhotoError("errors.pick.unsupportedFormat") },
        photo(2),
        { error: new PickPhotoError("errors.pick.tooLarge") },
      ])
      .mockResolvedValueOnce(null);
    mockApi.uploadPhoto.mockResolvedValueOnce(created(2));
    await render(<GalleryScreen />);
    await upload();
    expect(
      await screen.findByText("2 photos were not uploaded."),
    ).toBeOnTheScreen();

    await upload();
    expect(screen.queryByText("2 photos were not uploaded.")).toBeNull();
  });

  it("does nothing when the picker is cancelled", async () => {
    jest.mocked(pickPhotos).mockResolvedValueOnce(null);
    await render(<GalleryScreen />);
    await upload();
    expect(mockApi.uploadPhoto).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Upload" })).toBeEnabled();
  });
});

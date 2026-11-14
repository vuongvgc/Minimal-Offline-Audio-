# Android acceptance checklist

Status: **NOT RUN ON A REAL ANDROID DEVICE**. Do not infer hardware results from desktop Chromium emulation.

Record device/model, Android version, Chrome version, app URL/build commit, date, battery saver/optimization settings, headset/car model, and each actual result. Use real MP3 and NotebookLM M4A/AAC files, a long (60+ minute) track, and at least two tracks in a playlist.

| Check           | Procedure and expected behavior                                                                                                                                                                          | Result  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Install         | Open HTTPS, wait for offline notice, install from Chrome menu, launch standalone. Icon, safe areas, readable layout.                                                                                     | Not run |
| Import          | Select several MP3/M4A files from Downloads; names and sizes appear. Duplicate imports skipped. Unsupported/corrupt files show errors without crashing.                                                  | Not run |
| Playback        | Play/pause, seek with slider and skip buttons, change speed 0.5–3×. Navigation does not interrupt playback.                                                                                              | Not run |
| Screen locked   | Play for 30–60 minutes with screen locked. Record stalls, battery settings, and whether Chrome was terminated.                                                                                           | Not run |
| Lock screen     | Verify metadata, play/pause, seek and next/previous when exposed by device. Position/rate are valid.                                                                                                     | Not run |
| Bluetooth       | Test headset and car controls, previous/next, disconnect and reconnect. Do not automatically force playback after a user pause.                                                                          | Not run |
| Calls           | Receive and end a phone call. Record browser behavior. App reflects native pause and provides manual resume; user pause is not overridden by app focus/visibility handlers.                              | Not run |
| Offline         | Enable airplane mode, reload, play imported files and switch tracks. No network required.                                                                                                                | Not run |
| Reopen          | Pause, close/reopen. Last track and position restored, no autoplay. Repeat after force termination; last 10 seconds may be lost.                                                                         | Not run |
| Playlists       | Create/rename, add/remove/reorder, play all/shuffle, repeat off/one/all, auto-next on/off. Reopen and verify persistence.                                                                                | Not run |
| Queue           | Play next, enqueue, reorder, remove, clear. Reopen and verify previous queue. Rapidly switch tracks; latest request wins.                                                                                | Not run |
| Learning        | Bookmark with note, edit, seek, delete. Test continue/unplayed/completed filters and 98% completion.                                                                                                     | Not run |
| Timer           | All presets, custom time, end-of-track and cancel. Test foreground and locked. Record any Android suspension delay, never promise exact suspension timing.                                               | Not run |
| Backup          | Export full, restore into a different empty browser profile at same app URL. Validate audio, progress, playlists/bookmarks. Restore twice without duplicate tracks.                                      | Not run |
| Metadata backup | Restore without audio, see missing-audio labels, import original files to reconnect.                                                                                                                     | Not run |
| Bad backup      | Truncate backup or select invalid file. Restore rejected, existing library unchanged. Test quota failure on a disposable profile.                                                                        | Not run |
| Deletion        | Cancel deletion once. Confirm current-track and bulk deletion. Playback stops, URLs and references cleaned; other audio remains.                                                                         | Not run |
| Update          | Keep old app open while new build is deployed. Notification appears on update discovery (next launch/reload). Apply while playing prompts pause. Pause and apply: no lost library. Offline reopen works. | Not run |
| Theme           | Auto follows Android appearance. Manual override persists. Inspect light outdoors, dark at night, 200% text zoom, large system fonts.                                                                    | Not run |
| Accessibility   | TalkBack labels, logical focus order, modal focus return, no horizontal page scroll, targets ≥48px, hardware keyboard focus.                                                                             | Not run |
| Driving mode    | Configure while parked. Large controls, simple progress/title. Exit works. Prefer Bluetooth; do not interact while driving.                                                                              | Not run |
| Storage         | Estimate visible when supported; persist request explains denial. Clearing site storage loses local data; restore trusted backup.                                                                        | Not run |

For failures, record the exact operation, expected vs actual result, codec, duration and size, network state, screen state, and whether audio stopped or only the interface paused. Never upload personal audio or backups as diagnostic data without the owner's consent.

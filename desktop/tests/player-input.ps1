# Only post to the focused HWND of the playback test process. Never send
# desktop-wide keystrokes, even if another app takes focus during the test.
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class PlayerInput {
    [StructLayout(LayoutKind.Sequential)]
    struct GuiInfo {
        public int size, flags;
        public IntPtr active, focus, capture, menu, move, caret;
        public int left, top, right, bottom;
    }

    [DllImport("user32.dll", SetLastError = true)]
    static extern bool GetGUIThreadInfo(uint threadId, ref GuiInfo info);
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")]
    static extern uint MapVirtualKey(uint code, uint type);
    [DllImport("user32.dll", SetLastError = true)]
    static extern bool PostMessage(IntPtr hwnd, uint message, IntPtr key, IntPtr flags);

    public static void Press(int processId, uint key, bool repeat) {
        var info = new GuiInfo { size = Marshal.SizeOf(typeof(GuiInfo)) };
        if (!GetGUIThreadInfo(0, ref info)) throw new Win32Exception();
        uint owner;
        GetWindowThreadProcessId(info.focus, out owner);
        if (owner != processId) throw new InvalidOperationException("Playback test does not have focus");
        int flags = 1 | ((int)MapVirtualKey(key, 0) << 16);
        var vk = new IntPtr(key);
        if (!PostMessage(info.focus, 0x100, vk, new IntPtr(flags)) ||
            (repeat && !PostMessage(info.focus, 0x100, vk, new IntPtr(flags | 0x40000000))) ||
            !PostMessage(info.focus, 0x101, vk, new IntPtr(flags | unchecked((int)0xc0000000))))
            throw new Win32Exception();
    }
}
'@

function Test-PlayerKeys([int]$ProcessId) {
    # Move focus onto a button. Auto-repeat must not toggle pause twice or
    # generate the pair of surface clicks that would switch fullscreen.
    [PlayerInput]::Press($ProcessId, 0x09, $false) # Tab
    Start-Sleep -Milliseconds 100
    [PlayerInput]::Press($ProcessId, 0x20, $true)  # Space
    Start-Sleep -Milliseconds 550
    [PlayerInput]::Press($ProcessId, 0x46, $true)  # F
    Start-Sleep -Milliseconds 650
    [PlayerInput]::Press($ProcessId, 0x1b, $false) # Esc
    Start-Sleep -Milliseconds 650
    [PlayerInput]::Press($ProcessId, 0x20, $false) # Space
}

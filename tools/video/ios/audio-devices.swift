// Lists the Mac's audio devices as "UID<TAB>name<TAB>outputs" lines, so run.mjs can prove the simulator's
// output device (devicectl settings audio) is the virtual BlackHole sink and not a real speaker.
//   swift tools/video/ios/audio-devices.swift
import CoreAudio
import Foundation

func prop<T>(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal, _ empty: T) -> T {
    var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    var size = UInt32(MemoryLayout<T>.size)
    var v = empty
    AudioObjectGetPropertyData(id, &addr, 0, nil, &size, &v)
    return v
}

var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDevices, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
var size: UInt32 = 0
AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size)
var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids)
for id in ids {
    let uid = prop(id, kAudioDevicePropertyDeviceUID, kAudioObjectPropertyScopeGlobal, "" as CFString) as String
    let name = prop(id, kAudioObjectPropertyName, kAudioObjectPropertyScopeGlobal, "" as CFString) as String
    var saddr = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyStreamConfiguration, mScope: kAudioObjectPropertyScopeOutput, mElement: kAudioObjectPropertyElementMain)
    var ssize: UInt32 = 0
    AudioObjectGetPropertyDataSize(id, &saddr, 0, nil, &ssize)
    let buf = UnsafeMutableRawPointer.allocate(byteCount: Int(max(ssize, 8)), alignment: 16)
    defer { buf.deallocate() }
    var outs = 0
    if ssize > 0, AudioObjectGetPropertyData(id, &saddr, 0, nil, &ssize, buf) == noErr {
        let list = UnsafeMutableAudioBufferListPointer(buf.assumingMemoryBound(to: AudioBufferList.self))
        for b in list { outs += Int(b.mNumberChannels) }
    }
    print("\(uid)\t\(name)\t\(outs)")
}

using System;
using System.Globalization;
using System.IO;
using System.Speech.Synthesis;
using System.Text;

internal static class DoclySpeech
{
    private static int Main(string[] args)
    {
        int rate;
        if (args.Length != 1 || !int.TryParse(args[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out rate)
            || rate < -5 || rate > 6)
        {
            return 2;
        }

        try
        {
            using (var reader = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8))
            using (var speech = new SpeechSynthesizer())
            using (var wave = new MemoryStream())
            {
                var buffer = new char[751];
                int length = reader.ReadBlock(buffer, 0, buffer.Length);
                var sentence = new string(buffer, 0, length);
                if (length > 750 || string.IsNullOrWhiteSpace(sentence)) return 2;
                speech.Rate = rate;
                speech.SetOutputToWaveStream(wave);
                speech.Speak(sentence);
                speech.SetOutputToNull();
                wave.WriteTo(Console.OpenStandardOutput());
                return 0;
            }
        }
        catch
        {
            return 1;
        }
    }
}
